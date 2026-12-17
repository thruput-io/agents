import { Effect } from "effect";
import {
	type PullRequest,
	type PullRequestReview,
	type PullsCreateReviewBody,
	pullsCreateReview,
	pullsGet,
	reposDownloadZipballArchive,
} from "../../generated/adapters/github/client.g.ts";
import { stripTopDirectory } from "./github-zip.ts";

interface GitHubClient {
	readonly getPull: (
		coords: readonly [string, string, number],
	) => Effect.Effect<PullRequest, Error>;
	readonly downloadZipball: (
		coords: readonly [string, string],
		ref: PullRequest["head"]["sha"],
	) => Effect.Effect<Uint8Array, Error>;
	readonly createReview: (
		coords: readonly [string, string, number],
		body: PullsCreateReviewBody,
	) => Effect.Effect<PullRequestReview, Error>;
}

interface GeneratedGitHubApi {
	readonly pullsGet: typeof pullsGet;
	readonly reposDownloadZipballArchive: typeof reposDownloadZipballArchive;
	readonly pullsCreateReview: typeof pullsCreateReview;
}

const HTTP_OK = 200;
const HTTP_FOUND = 302;

const downloadBytes = (url: string): Effect.Effect<Uint8Array, Error> =>
	Effect.tryPromise(() => fetch(url)).pipe(
		Effect.flatMap((res) => {
			if (!res.ok) {
				return Effect.fail(new Error(`GitHub zipball HTTP ${res.status}`));
			}
			return Effect.tryPromise(
				async () => new Uint8Array(await res.arrayBuffer()),
			);
		}),
	);

const generatedApi: GeneratedGitHubApi = {
	pullsGet,
	reposDownloadZipballArchive,
	pullsCreateReview,
};

const isOk = <T, R extends { readonly status: number; readonly data: T }>(
	res: R,
): res is Extract<R, { readonly status: 200 }> => res.status === HTTP_OK;

const fetchData = <T, R extends { readonly status: number; readonly data: T }>(
	request: () => Promise<R>,
): Effect.Effect<Extract<R, { readonly status: 200 }>["data"], Error> =>
	Effect.tryPromise(request).pipe(
		Effect.flatMap((res) => {
			if (isOk(res)) {
				return Effect.succeed(res.data);
			}
			return Effect.fail(new Error(`GitHub HTTP ${res.status}`));
		}),
	);

const fetchZipball = (
	api: GeneratedGitHubApi,
	[owner, repo, ref]: readonly [string, string, PullRequest["head"]["sha"]],
	[init, fetchBytes]: readonly [
		RequestInit,
		(url: string) => Effect.Effect<Uint8Array, Error>,
	],
): Effect.Effect<Uint8Array, Error> =>
	Effect.tryPromise(() =>
		api.reposDownloadZipballArchive(owner, repo, ref, {
			...init,
			redirect: "manual",
		}),
	).pipe(
		Effect.flatMap((res) => {
			const location = res.headers.get("location");
			if (res.status === HTTP_FOUND && location !== null) {
				return fetchBytes(location).pipe(Effect.map(stripTopDirectory));
			}
			return Effect.fail(new Error(`GitHub HTTP ${res.status}`));
		}),
	);

const createGitHubClient = (
	init: RequestInit,
	api: GeneratedGitHubApi = generatedApi,
	fetchBytes: (url: string) => Effect.Effect<Uint8Array, Error> = downloadBytes,
): GitHubClient => ({
	getPull: ([owner, repo, num]: readonly [
		string,
		string,
		number,
	]): Effect.Effect<PullRequest, Error> =>
		fetchData(() => api.pullsGet(owner, repo, num, init)),
	downloadZipball: (
		[owner, repo]: readonly [string, string],
		ref: PullRequest["head"]["sha"],
	): Effect.Effect<Uint8Array, Error> =>
		fetchZipball(api, [owner, repo, ref], [init, fetchBytes]),
	createReview: (
		[owner, repo, num]: readonly [string, string, number],
		body: PullsCreateReviewBody,
	): Effect.Effect<PullRequestReview, Error> =>
		fetchData(() => api.pullsCreateReview(owner, repo, num, body, init)),
});

export type { GitHubClient };
export { createGitHubClient };
