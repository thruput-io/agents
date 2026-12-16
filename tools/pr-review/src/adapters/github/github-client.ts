import { Config, Effect } from "effect";
import {
	type PullRequest,
	type PullRequestReview,
	type PullsCreateReviewBody,
	pullsCreateReview,
	pullsGet,
	pullsListReviews,
	reposDownloadZipballArchive,
} from "../../generated/adapters/github/client.g.ts";
import { stripTopDirectory } from "./github-zip.ts";

interface GitHubClient {
	readonly getPull: (
		coords: readonly [string, string, number],
	) => Effect.Effect<PullRequest, Error>;
	readonly listReviews: (
		coords: readonly [string, string, number],
	) => Effect.Effect<readonly PullRequestReview[], Error>;
	readonly downloadZipball: (
		coords: readonly [string, string],
		ref: string,
	) => Effect.Effect<Uint8Array, Error>;
	readonly createReview: (
		coords: readonly [string, string, number],
		body: PullsCreateReviewBody,
	) => Effect.Effect<PullRequestReview, Error>;
}

interface GeneratedGitHubApi {
	readonly pullsGet: typeof pullsGet;
	readonly pullsListReviews: typeof pullsListReviews;
	readonly reposDownloadZipballArchive: typeof reposDownloadZipballArchive;
	readonly pullsCreateReview: typeof pullsCreateReview;
}

const GH_TOKEN_KEY = "GH_TOKEN";
const HTTP_OK = 200;

const generatedApi: GeneratedGitHubApi = {
	pullsGet,
	pullsListReviews,
	reposDownloadZipballArchive,
	pullsCreateReview,
};

const readConfig: typeof Config.String = Config.String;

const readToken = (): Effect.Effect<string> =>
	Effect.gen(function* loadToken() {
		return yield* readConfig(GH_TOKEN_KEY).pipe(Config.withDefault(""));
	}).pipe(Effect.orElseSucceed(() => ""));

const requestInit = (): Effect.Effect<RequestInit> =>
	readToken().pipe(
		Effect.map((token): RequestInit => {
			const base: Record<string, string> = {
				accept: "application/vnd.github+json",
				"x-github-api-version": "2022-11-28",
				"user-agent": "thruput-review-tool",
			};
			if (token.length > 0) {
				return { headers: { ...base, authorization: `Bearer ${token}` } };
			}
			return { headers: base };
		}),
	);

const httpError = (status: number): Error => new Error(`GitHub HTTP ${status}`);

const checkOk = <R extends { readonly status: number }>(
	call: (init: RequestInit) => Promise<R>,
): Effect.Effect<Extract<R, { readonly status: 200 }>, Error> =>
	requestInit().pipe(
		Effect.flatMap((init) => Effect.tryPromise(() => call(init))),
		Effect.filterOrFail(
			(res): res is Extract<R, { readonly status: 200 }> =>
				res.status === HTTP_OK,
			(res) => httpError(res.status),
		),
	);

const fetchZipball = (
	api: GeneratedGitHubApi,
	[owner, repo]: readonly [string, string],
	ref: string,
): Effect.Effect<Uint8Array, Error> =>
	checkOk((init) =>
		api.reposDownloadZipballArchive(owner, repo, ref, init),
	).pipe(
		Effect.flatMap((res) =>
			Effect.tryPromise(async () =>
				stripTopDirectory(new Uint8Array(await res.data.arrayBuffer())),
			),
		),
	);

const createGitHubClient = (
	api: GeneratedGitHubApi = generatedApi,
): GitHubClient => ({
	getPull: ([owner, repo, num]: readonly [
		string,
		string,
		number,
	]): Effect.Effect<PullRequest, Error> =>
		checkOk((init) => api.pullsGet(owner, repo, num, init)).pipe(
			Effect.map((res) => res.data),
		),
	listReviews: ([owner, repo, num]: readonly [
		string,
		string,
		number,
	]): Effect.Effect<readonly PullRequestReview[], Error> =>
		checkOk((init) =>
			api.pullsListReviews(owner, repo, num, undefined, init),
		).pipe(Effect.map((res) => res.data)),
	downloadZipball: (
		coords: readonly [string, string],
		ref: string,
	): Effect.Effect<Uint8Array, Error> => fetchZipball(api, coords, ref),
	createReview: (
		[owner, repo, num]: readonly [string, string, number],
		body: PullsCreateReviewBody,
	): Effect.Effect<PullRequestReview, Error> =>
		checkOk((init) => api.pullsCreateReview(owner, repo, num, body, init)).pipe(
			Effect.map((res) => res.data),
		),
});

export type { GitHubClient };
export { createGitHubClient };
