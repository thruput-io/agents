import { Effect } from "effect";
import type { CommitSha } from "../../domain/index.ts";
import {
	type PullRequest,
	type PullRequestReview,
	type PullsCreateReviewBody,
	pullsCreateReview,
	pullsGet,
	reposDownloadZipballArchive,
} from "../../generated/adapters/github/client.g.ts";
import type { GitHubToken } from "./github-token.ts";
import { stripTopDirectory } from "./github-zip.ts";

interface GitHubClient {
	readonly getPull: (
		coords: readonly [string, string, number],
	) => Effect.Effect<PullRequest, Error>;
	readonly downloadZipball: (
		coords: readonly [string, string],
		ref: CommitSha,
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
	[owner, repo, ref]: readonly [string, string, CommitSha],
	init: RequestInit,
): Effect.Effect<Uint8Array, Error> =>
	checkOk(() =>
		ref.fold((sha) => api.reposDownloadZipballArchive(owner, repo, sha, init)),
	).pipe(
		Effect.flatMap((res) =>
			Effect.tryPromise(async () =>
				stripTopDirectory(new Uint8Array(await res.data.arrayBuffer())),
			),
		),
	);

const createGitHubClient = (
	token: GitHubToken,
	api: GeneratedGitHubApi = generatedApi,
): GitHubClient => {
	const init = token.requestInit();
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
			ref: CommitSha,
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
