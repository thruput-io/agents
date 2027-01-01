import { Effect } from "effect";
import {
	decode as decodePull,
	encode as encodeAddress,
} from "../../codecs/adapters/github-address.ts";
import {
	decode as decodeReview,
	encode as encodeReview,
} from "../../codecs/adapters/github-review.ts";
import type {
	Host,
	HostError,
	NotReviewable,
	PackagedChange,
	Review,
	Session,
	TargetUrl,
	ThreadOperation,
	UnknownFormat,
} from "../../domain/index.ts";
import {
	type PullRequest,
	pullsCreateReview,
	pullsGet,
	reposDownloadZipballArchive,
} from "../../generated/adapters/github/client.g.ts";
import type {
	GitHubText,
	GitObjectId,
} from "../../generated/adapters/github/graphql.ts";
import { GitHubGraphql } from "./github-graphql.ts";
import { stripTopDirectory } from "./github-zip.ts";

class GitHubHost implements Host {
	private readonly init: RequestInit;
	private readonly graphql: GitHubGraphql;
	private readonly parseAddress: typeof encodeAddress;
	private readonly rejectThread: (
		operation: ThreadOperation,
	) => Effect.Effect<ThreadOperation, HostError>;

	private constructor(init: RequestInit) {
		this.init = init;
		this.graphql = GitHubGraphql.create(init);
		this.parseAddress = encodeAddress;
		this.rejectThread = (
			op: ThreadOperation,
		): Effect.Effect<ThreadOperation, HostError> => op.unsupported();
		Object.freeze(this);
	}

	static create(init: RequestInit): GitHubHost {
		return new GitHubHost(init);
	}

	private static fetchArchive(
		location: GitHubText,
	): Effect.Effect<Uint8Array, Error> {
		return Effect.tryPromise(() => fetch(location)).pipe(
			Effect.flatMap((dl) => {
				if (!dl.ok) {
					return Effect.fail(new Error(`GitHub zipball HTTP ${dl.status}`));
				}
				return Effect.tryPromise(async () =>
					stripTopDirectory(new Uint8Array(await dl.arrayBuffer())),
				);
			}),
		);
	}

	private getPull(
		target: Effect.Success<ReturnType<typeof encodeAddress>>,
	): Effect.Effect<PullRequest, Error> {
		const httpOk = 200;
		return Effect.tryPromise(() =>
			pullsGet(target.pullRequest(), this.init),
		).pipe(
			Effect.flatMap((res) => {
				if (res.status === httpOk) {
					return Effect.succeed(res.data);
				}
				return Effect.fail(new Error(`GitHub HTTP ${res.status}`));
			}),
		);
	}

	private createReview(
		target: Effect.Success<ReturnType<typeof encodeAddress>>,
		body: Effect.Success<ReturnType<typeof encodeReview>>,
	): Effect.Effect<void, Error> {
		const httpOk = 200;
		return Effect.tryPromise(() =>
			pullsCreateReview(target.reviewTarget(), body, this.init),
		).pipe(
			Effect.flatMap((res) => {
				if (res.status === httpOk) {
					return Effect.void;
				}
				return Effect.fail(new Error(`GitHub HTTP ${res.status}`));
			}),
		);
	}

	private downloadZipball(
		target: Effect.Success<ReturnType<typeof encodeAddress>>,
		ref: GitObjectId,
	): Effect.Effect<Uint8Array, Error> {
		const httpFound = 302;
		return Effect.tryPromise(() =>
			reposDownloadZipballArchive(target.archive(ref), {
				...this.init,
				redirect: "manual",
			}),
		).pipe(
			Effect.flatMap((res) => {
				const location = res.headers.get("location");
				if (res.status === httpFound && location !== null) {
					return GitHubHost.fetchArchive(location);
				}
				return Effect.fail(new Error(`GitHub HTTP ${res.status}`));
			}),
		);
	}

	private attachPrior(
		target: Effect.Success<ReturnType<typeof encodeAddress>>,
		change: PackagedChange,
	): Effect.Effect<PackagedChange, NotReviewable> {
		return this.graphql.fetchThreads(target.threadsQuery()).pipe(
			Effect.flatMap((query) =>
				GitHubGraphql.priorHeadSha(query).pipe(
					Effect.matchEffect({
						onFailure: () => Effect.succeed(change),
						onSuccess: (sha: GitObjectId) =>
							decodeReview.withPrior(
								change,
								this.downloadZipball(target, sha),
								decodeReview.priorThreads(query),
							),
					}),
				),
			),
		);
	}

	private loadChange(
		target: Effect.Success<ReturnType<typeof encodeAddress>>,
	): Effect.Effect<PackagedChange, NotReviewable> {
		return target.reviewablePull(this.getPull(target)).pipe(
			Effect.flatMap((pull) =>
				decodePull(
					target,
					this.downloadZipball(target, pull.base.sha),
					this.downloadZipball(target, pull.head.sha),
				),
			),
			Effect.flatMap((change) => this.attachPrior(target, change)),
		);
	}

	canHandle(url: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> {
		return this.parseAddress(url).pipe(Effect.as(url));
	}

	applyThreadOperation(
		operation: ThreadOperation,
	): Effect.Effect<ThreadOperation, HostError> {
		return this.rejectThread(operation);
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return this.parseAddress(url).pipe(
			Effect.flatMap((target) => this.loadChange(target)),
		);
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		return decodeReview.adoptReview(
			this.parseAddress(session.targetUrl()).pipe(
				Effect.flatMap((target) =>
					this.getPull(target).pipe(
						Effect.flatMap((pr) => encodeReview(pr, review)),
						Effect.flatMap((body) => this.createReview(target, body)),
						Effect.as(review),
					),
				),
			),
		);
	}
}

export { GitHubHost };
