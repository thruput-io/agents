import { Effect } from "effect";
import {
	decode as decodePull,
	encode as encodeAddress,
} from "../../codecs/adapters/github-address.ts";
import {
	decode as decodeReviewResult,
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
	pullsCreateReview,
	pullsGet,
	reposDownloadZipballArchive,
} from "../../generated/adapters/github/client.g.ts";
import type {
	GitHubText,
	GitObjectId,
} from "../../generated/adapters/github/graphql.ts";
import { stripTopDirectory } from "./github-zip.ts";

const HTTP_OK = 200;

const getPull = (
	[owner, repo, num]: readonly [string, string, number],
	init: RequestInit,
): Effect.Effect<
	Extract<
		Awaited<ReturnType<typeof pullsGet>>,
		{ readonly status: 200 }
	>["data"],
	Error
> =>
	Effect.tryPromise(() => pullsGet(owner, repo, num, init)).pipe(
		Effect.flatMap((res) => {
			if (res.status === HTTP_OK) {
				return Effect.succeed(res.data);
			}
			return Effect.fail(new Error(`GitHub HTTP ${res.status}`));
		}),
	);

class GitHubHost implements Host {
	private readonly init: RequestInit;
	private readonly encodeGitHubUrl: typeof encodeAddress;

	private constructor(init: RequestInit) {
		this.init = init;
		this.encodeGitHubUrl = encodeAddress;
		Object.freeze(this);
	}

	applyThreadOperation(
		operation: ThreadOperation,
		session: Session,
	): Effect.Effect<ThreadOperation, HostError | UnknownFormat> {
		return Effect.andThen(
			this.encodeGitHubUrl(session.targetUrl()),
			operation.unsupported(),
		);
	}

	static create(init: RequestInit): GitHubHost {
		return new GitHubHost(init);
	}

	canHandle(url: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> {
		return this.encodeGitHubUrl(url).pipe(Effect.as(url));
	}

	private static readBytes(dl: Response): Effect.Effect<Uint8Array, Error> {
		if (!dl.ok) {
			return Effect.fail(new Error(`GitHub zipball HTTP ${dl.status}`));
		}
		return Effect.tryPromise(
			async () => new Uint8Array(await dl.arrayBuffer()),
		);
	}

	private downloadZipball(
		repoPair: readonly [GitHubText, GitHubText],
		ref: GitObjectId,
	): Effect.Effect<Uint8Array, Error> {
		const httpFound = 302;
		return Effect.tryPromise(() =>
			reposDownloadZipballArchive(repoPair[0], repoPair[1], ref, {
				...this.init,
				redirect: "manual",
			}),
		).pipe(
			Effect.flatMap((res) => {
				const location = res.headers.get("location");
				if (res.status === httpFound && location !== null) {
					return Effect.tryPromise(() => fetch(location)).pipe(
						Effect.flatMap(GitHubHost.readBytes),
						Effect.map(stripTopDirectory),
					);
				}
				return Effect.fail(new Error(`GitHub HTTP ${res.status}`));
			}),
		);
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return this.encodeGitHubUrl(url).pipe(
			Effect.flatMap((coords) =>
				decodePull(
					url,
					getPull([coords[0], coords[1], coords[2]], this.init),
					(commitPair) =>
						Effect.all(
							[
								this.downloadZipball([coords[0], coords[1]], commitPair[0]),
								this.downloadZipball([coords[0], coords[1]], commitPair[1]),
							],
							{ concurrency: "unbounded" },
						),
				),
			),
		);
	}

	private postForCoords(
		coords: Parameters<typeof getPull>[0],
		review: Review,
	): Effect.Effect<Review, Error | HostError> {
		return getPull(coords, this.init).pipe(
			Effect.flatMap((pr) => encodeReview(pr, review)),
			Effect.flatMap((body) =>
				Effect.tryPromise(() =>
					pullsCreateReview(coords[0], coords[1], coords[2], body, this.init),
				),
			),
			Effect.filterOrFail(
				(res) => res.status === HTTP_OK,
				(res) => new Error(`GitHub HTTP ${res.status}`),
			),
			Effect.as(review),
		);
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		return decodeReviewResult(
			this.encodeGitHubUrl(session.targetUrl()).pipe(
				Effect.flatMap((coords) => this.postForCoords(coords, review)),
			),
		);
	}
}

export { GitHubHost };
