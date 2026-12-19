import { Effect } from "effect";
import {
	decode as decodeChange,
	encode as encodeAddress,
} from "../../codecs/adapters/github-address.ts";
import { encode as encodeReview } from "../../codecs/adapters/github-review.ts";
import { HostError } from "../../domain/errors.ts";
import type {
	Host,
	NotReviewable,
	PackagedChange,
	Review,
	Session,
	TargetUrl,
	UnknownFormat,
} from "../../domain/index.ts";
import { PackagedChange as PackagedChangeFactory } from "../../domain/packaged-change.ts";
import {
	pullsCreateReview,
	pullsGet,
	reposDownloadZipballArchive,
} from "../../generated/adapters/github/client.g.ts";
import { stripTopDirectory } from "./github-zip.ts";

const HTTP_OK = 200;
const HTTP_FOUND = 302;

const checkOk = <T, R extends { readonly status: number; readonly data: T }>(
	request: () => Promise<R>,
): Effect.Effect<Extract<R, { readonly status: 200 }>["data"], Error> =>
	Effect.tryPromise(request).pipe(
		Effect.flatMap((res) => {
			if (res.status === HTTP_OK) {
				return Effect.succeed(
					res.data as Extract<R, { readonly status: 200 }>["data"],
				);
			}
			return Effect.fail(new Error(`GitHub HTTP ${res.status}`));
		}),
	);

const checkGitHubUrl = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encodeAddress(url).pipe(Effect.as(url));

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

	private downloadZipball(
		[owner, repo]: readonly [string, string],
		ref: string,
	): Effect.Effect<Uint8Array, Error> {
		return Effect.tryPromise(() =>
			reposDownloadZipballArchive(owner, repo, ref, {
				...this.init,
				redirect: "manual",
			}),
		).pipe(
			Effect.flatMap((res) => {
				const location = res.headers.get("location");
				if (res.status === HTTP_FOUND && location !== null) {
					return Effect.tryPromise(() => fetch(location)).pipe(
						Effect.flatMap((dl) => {
							if (!dl.ok) {
								return Effect.fail(new Error(`GitHub zipball HTTP ${dl.status}`));
							}
							return Effect.tryPromise(
								async () => new Uint8Array(await dl.arrayBuffer()),
							);
						}),
						Effect.map(stripTopDirectory),
					);
				}
				return Effect.fail(new Error(`GitHub HTTP ${res.status}`));
			}),
		);
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return encodeAddress(url).pipe(
			Effect.flatMap(([owner, repo, num]) => {
				const refs = checkOk(() => pullsGet(owner, repo, num, this.init)).pipe(
					Effect.mapError((err: Error): HostError => HostError.adopt(err)),
					Effect.flatMap(decodeChange),
				);
				return PackagedChangeFactory.fromRefs(url, refs, ([baseSha, headSha]) =>
					Effect.all(
						[
							this.downloadZipball([owner, repo], baseSha),
							this.downloadZipball([owner, repo], headSha),
						],
						{ concurrency: "unbounded" },
					),
				);
			}),
		);
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		return encodeAddress(session.targetUrl()).pipe(
			Effect.flatMap(([owner, repo, num]) =>
				checkOk(() => pullsGet(owner, repo, num, this.init)).pipe(
					Effect.flatMap((pr) => encodeReview(pr, review)),
					Effect.flatMap((body) =>
						checkOk(() =>
							pullsCreateReview(owner, repo, num, body, this.init),
						),
					),
				),
			),
			Effect.mapError(
				(err: Error | HostError | UnknownFormat): HostError =>
					HostError.adopt(err),
			),
			Effect.as(review),
		);
	}
}

export { GitHubHost };
