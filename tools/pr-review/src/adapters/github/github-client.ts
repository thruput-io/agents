import { env } from "node:process";
import { Effect } from "effect";
import type { GitHubTarget } from "../../codecs/adapters/github-address.ts";
import {
	type CreatedReview,
	type CreateReviewBody,
	type PullRequest,
	type PullRequestReview,
	pullsCreateReview,
	pullsGet,
	pullsListReviews,
	reposDownloadZipballArchive,
} from "../../generated/adapters/github/client.g.ts";
import { stripTopDirectory } from "./github-zip.ts";

interface GitHubClient {
	readonly getPull: (target: GitHubTarget) => Effect.Effect<PullRequest, Error>;
	readonly listReviews: (
		target: GitHubTarget,
	) => Effect.Effect<readonly PullRequestReview[], Error>;
	readonly downloadZipball: (
		target: GitHubTarget,
		ref: string,
	) => Effect.Effect<Uint8Array, Error>;
	readonly createReview: (
		target: GitHubTarget,
		body: CreateReviewBody,
	) => Effect.Effect<CreatedReview, Error>;
}

interface GeneratedGitHubApi {
	readonly pullsGet: typeof pullsGet;
	readonly pullsListReviews: typeof pullsListReviews;
	readonly reposDownloadZipballArchive: typeof reposDownloadZipballArchive;
	readonly pullsCreateReview: typeof pullsCreateReview;
}

const GH_TOKEN_KEY = "GH_TOKEN";
const HTTP_OK_MIN = 200;
const HTTP_OK_MAX = 300;

const generatedApi: GeneratedGitHubApi = {
	pullsGet,
	pullsListReviews,
	reposDownloadZipballArchive,
	pullsCreateReview,
};

const requestInit = (): RequestInit => {
	const base: Record<string, string> = {
		accept: "application/vnd.github+json",
		"x-github-api-version": "2022-11-28",
		"user-agent": "thruput-review-tool",
	};
	const token = env[GH_TOKEN_KEY];

	if (token !== undefined && token.length > 0) {
		return { headers: { ...base, authorization: `Bearer ${token}` } };
	}

	return { headers: base };
};

const httpError = (status: number): Error => new Error(`GitHub HTTP ${status}`);
const callError = (): Error => new Error("GitHub request failed");

const checkStatus = <R extends { readonly status: number }>(
	call: () => Promise<R>,
): Effect.Effect<R, Error> =>
	Effect.tryPromise({ try: call, catch: callError }).pipe(
		Effect.filterOrFail(
			(res) => res.status >= HTTP_OK_MIN && res.status < HTTP_OK_MAX,
			(res) => httpError(res.status),
		),
	);

const fetchZipball = (
	api: GeneratedGitHubApi,
	target: GitHubTarget,
	ref: string,
): Effect.Effect<Uint8Array, Error> => {
	const [owner, repo] = target.coordinates();

	return checkStatus(() =>
		api.reposDownloadZipballArchive(owner, repo, ref, requestInit()),
	).pipe(
		Effect.flatMap((res) =>
			Effect.tryPromise({
				try: async () =>
					stripTopDirectory(new Uint8Array(await res.data.arrayBuffer())),
				catch: callError,
			}),
		),
	);
};

const createGitHubClient = (
	api: GeneratedGitHubApi = generatedApi,
): GitHubClient => ({
	getPull: (target: GitHubTarget): Effect.Effect<PullRequest, Error> => {
		const [owner, repo, num] = target.coordinates();
		return checkStatus(() =>
			api.pullsGet(owner, repo, num, requestInit()),
		).pipe(Effect.map((res) => res.data));
	},
	listReviews: (
		target: GitHubTarget,
	): Effect.Effect<readonly PullRequestReview[], Error> => {
		const [owner, repo, num] = target.coordinates();
		return checkStatus(() =>
			api.pullsListReviews(owner, repo, num, requestInit()),
		).pipe(Effect.map((res) => res.data));
	},
	downloadZipball: (
		target: GitHubTarget,
		ref: string,
	): Effect.Effect<Uint8Array, Error> => fetchZipball(api, target, ref),
	createReview: (
		target: GitHubTarget,
		body: CreateReviewBody,
	): Effect.Effect<CreatedReview, Error> => {
		const [owner, repo, num] = target.coordinates();
		return checkStatus(() =>
			api.pullsCreateReview(owner, repo, num, body, requestInit()),
		).pipe(Effect.map((res) => res.data));
	},
});

export type { GitHubClient };
export { createGitHubClient };
