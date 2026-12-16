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
		ref: string,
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

const generatedApi: GeneratedGitHubApi = {
	pullsGet,
	reposDownloadZipballArchive,
	pullsCreateReview,
};

const requestInitFor = (token: string): RequestInit => {
	const base: Record<string, string> = {
		accept: "application/vnd.github+json",
		"x-github-api-version": "2022-11-28",
		"user-agent": "thruput-review-tool",
	};
	if (token.length > 0) {
		return { headers: { ...base, authorization: `Bearer ${token}` } };
	}
	return { headers: base };
};

const httpError = (status: number): Error => new Error(`GitHub HTTP ${status}`);

const checkOk = <R extends { readonly status: number }>(
	call: () => Promise<R>,
): Effect.Effect<Extract<R, { readonly status: 200 }>, Error> =>
	Effect.tryPromise(call).pipe(
		Effect.filterOrFail(
			(res): res is Extract<R, { readonly status: 200 }> =>
				res.status === HTTP_OK,
			(res) => httpError(res.status),
		),
	);

const fetchZipball = (
	api: GeneratedGitHubApi,
	[owner, repo, ref]: readonly [string, string, string],
	init: RequestInit,
): Effect.Effect<Uint8Array, Error> =>
	checkOk(() => api.reposDownloadZipballArchive(owner, repo, ref, init)).pipe(
		Effect.flatMap((res) =>
			Effect.tryPromise(async () =>
				stripTopDirectory(new Uint8Array(await res.data.arrayBuffer())),
			),
		),
	);

const createGitHubClient = (
	token: string,
	api: GeneratedGitHubApi = generatedApi,
): GitHubClient => {
	const init = requestInitFor(token);
	return {
		getPull: ([owner, repo, num]: readonly [
			string,
			string,
			number,
		]): Effect.Effect<PullRequest, Error> =>
			checkOk(() => api.pullsGet(owner, repo, num, init)).pipe(
				Effect.map((res) => res.data),
			),
		downloadZipball: (
			[owner, repo]: readonly [string, string],
			ref: string,
		): Effect.Effect<Uint8Array, Error> =>
			fetchZipball(api, [owner, repo, ref], init),
		createReview: (
			[owner, repo, num]: readonly [string, string, number],
			body: PullsCreateReviewBody,
		): Effect.Effect<PullRequestReview, Error> =>
			checkOk(() => api.pullsCreateReview(owner, repo, num, body, init)).pipe(
				Effect.map((res) => res.data),
			),
	};
};

export type { GitHubClient };
export { createGitHubClient };
