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
const HTTP_FOUND = 302;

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

const createReview = (
	[owner, repo, num]: readonly [string, string, number],
	body: Parameters<typeof pullsCreateReview>[3],
	init: RequestInit,
): Effect.Effect<void, Error> =>
	Effect.tryPromise(() => pullsCreateReview(owner, repo, num, body, init)).pipe(
		Effect.flatMap((res) => {
			if (res.status === HTTP_OK) {
				return Effect.void;
			}
			return Effect.fail(new Error(`GitHub HTTP ${res.status}`));
		}),
	);

const readResponseBytes = (dl: Response): Effect.Effect<Uint8Array, Error> => {
	if (!dl.ok) {
		return Effect.fail(new Error(`GitHub zipball HTTP ${dl.status}`));
	}
	return Effect.tryPromise(async () => new Uint8Array(await dl.arrayBuffer()));
};

const checkGitHubUrl = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encodeAddress(url).pipe(Effect.as(url));

const rejectGitHubThread = (
	operation: ThreadOperation,
): Effect.Effect<ThreadOperation, HostError> => operation.unsupported();

class GitHubHost implements Host {
	private readonly init: RequestInit;

	private constructor(init: RequestInit) {
		this.init = init;
		Object.freeze(this);
	}

	static create(init: RequestInit): GitHubHost {
		return new GitHubHost(init);
	}

	readonly canHandle = checkGitHubUrl;
	readonly applyThreadOperation = rejectGitHubThread;

	private downloadZipball(
		repoPair: readonly [GitHubText, GitHubText],
		ref: GitObjectId,
	): Effect.Effect<Uint8Array, Error> {
		return Effect.tryPromise(() =>
			reposDownloadZipballArchive(repoPair[0], repoPair[1], ref, {
				...this.init,
				redirect: "manual",
			}),
		).pipe(
			Effect.flatMap((res) => {
				const location = res.headers.get("location");
				if (res.status === HTTP_FOUND && location !== null) {
					return Effect.tryPromise(() => fetch(location)).pipe(
						Effect.flatMap(readResponseBytes),
						Effect.map(stripTopDirectory),
					);
				}
				return Effect.fail(new Error(`GitHub HTTP ${res.status}`));
			}),
		);
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return encodeAddress(url).pipe(
			Effect.flatMap(([owner, repo, num]) =>
				decodePull(
					url,
					getPull([owner, repo, num], this.init),
					([baseSha, headSha]) =>
						Effect.all(
							[
								this.downloadZipball([owner, repo], baseSha),
								this.downloadZipball([owner, repo], headSha),
							],
							{ concurrency: "unbounded" },
						),
				),
			),
		);
	}

	private postForCoords(
		coords: readonly [string, string, number],
		review: Review,
	): Effect.Effect<Review, Error | HostError> {
		return getPull(coords, this.init).pipe(
			Effect.flatMap((pr) => encodeReview(pr, review)),
			Effect.flatMap((body) => createReview(coords, body, this.init)),
			Effect.as(review),
		);
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		return decodeReviewResult(
			encodeAddress(session.targetUrl()).pipe(
				Effect.flatMap((coords) => this.postForCoords(coords, review)),
			),
		);
	}
}

export { GitHubHost };
