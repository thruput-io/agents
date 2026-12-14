import { env } from "node:process";
import { Effect } from "effect";
import {
	type GitHubTarget,
	hostFailure,
	type PullSnapshot,
	type ReviewEntry,
} from "../../codecs/adapters/github-address.ts";
import type { HostError } from "../../domain/index.ts";
import {
	pullsCreateReview,
	pullsGet,
	pullsListReviews,
	reposDownloadZipballArchive,
} from "../../generated/adapters/github/client.g.ts";
import {
	type CreatedReviewOutput,
	type CreateReviewBody,
	PullsCreateReviewBody,
	PullsCreateReviewResponse,
	PullsGetResponse,
	PullsListReviewsResponse,
} from "../../generated/adapters/github/github.g.ts";
import { stripTopDirectory } from "./github-zip.ts";

interface GitHubClient {
	readonly getPull: (
		target: GitHubTarget,
	) => Effect.Effect<PullSnapshot, HostError>;
	readonly listReviews: (
		target: GitHubTarget,
	) => Effect.Effect<readonly ReviewEntry[], HostError>;
	readonly downloadZipball: (
		target: GitHubTarget,
		ref: string,
	) => Effect.Effect<Uint8Array, HostError>;
	readonly createReview: (
		target: GitHubTarget,
		body: CreateReviewBody,
	) => Effect.Effect<CreatedReviewOutput, HostError>;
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

const checkStatus = <R extends { readonly status: number }>(
	call: () => Promise<R>,
): Effect.Effect<R, HostError> =>
	Effect.tryPromise({ try: call, catch: hostFailure }).pipe(
		Effect.filterOrFail(
			(res) => res.status >= HTTP_OK_MIN && res.status < HTTP_OK_MAX,
			hostFailure,
		),
	);

const decodeWith = <T>(fn: () => T): Effect.Effect<T, HostError> =>
	Effect.try({ try: fn, catch: hostFailure });

const fetchPull = (
	api: GeneratedGitHubApi,
	target: GitHubTarget,
): Effect.Effect<PullSnapshot, HostError> => {
	const [owner, repo, num] = target.coordinates();

	return checkStatus(() => api.pullsGet(owner, repo, num, requestInit())).pipe(
		Effect.flatMap((res) =>
			decodeWith(() => PullsGetResponse.decode(res.data)),
		),
		Effect.map((wire) => ({
			state: wire.state,
			mergeableState: wire.mergeable_state ?? "",
			changedFiles: wire.changed_files,
			additions: wire.additions,
			deletions: wire.deletions,
			baseSha: wire.base.sha,
			headSha: wire.head.sha,
		})),
	);
};

const fetchReviews = (
	api: GeneratedGitHubApi,
	target: GitHubTarget,
): Effect.Effect<readonly ReviewEntry[], HostError> => {
	const [owner, repo, num] = target.coordinates();

	return checkStatus(() =>
		api.pullsListReviews(owner, repo, num, requestInit()),
	).pipe(
		Effect.flatMap((res) =>
			decodeWith(() => PullsListReviewsResponse.decode(res.data)),
		),
		Effect.map((wire) =>
			wire.map((entry) => ({
				state: entry.state,
				commitId: entry.commit_id ?? "",
				body: entry.body,
			})),
		),
	);
};

const fetchZipball = (
	api: GeneratedGitHubApi,
	target: GitHubTarget,
	ref: string,
): Effect.Effect<Uint8Array, HostError> => {
	const [owner, repo] = target.coordinates();

	return checkStatus(() =>
		api.reposDownloadZipballArchive(owner, repo, ref, requestInit()),
	).pipe(
		Effect.flatMap((res) =>
			Effect.tryPromise({
				try: async () =>
					stripTopDirectory(new Uint8Array(await res.data.arrayBuffer())),
				catch: hostFailure,
			}),
		),
	);
};

const postReview = (
	api: GeneratedGitHubApi,
	target: GitHubTarget,
	body: CreateReviewBody,
): Effect.Effect<CreatedReviewOutput, HostError> => {
	const [owner, repo, num] = target.coordinates();

	return decodeWith(() => PullsCreateReviewBody.encode(body)).pipe(
		Effect.flatMap((encoded) =>
			checkStatus(() =>
				api.pullsCreateReview(owner, repo, num, encoded, requestInit()),
			),
		),
		Effect.flatMap((res) =>
			decodeWith(() => PullsCreateReviewResponse.decode(res.data)),
		),
	);
};

const createGitHubClient = (
	api: GeneratedGitHubApi = generatedApi,
): GitHubClient => ({
	getPull: (target: GitHubTarget): Effect.Effect<PullSnapshot, HostError> =>
		fetchPull(api, target),
	listReviews: (
		target: GitHubTarget,
	): Effect.Effect<readonly ReviewEntry[], HostError> =>
		fetchReviews(api, target),
	downloadZipball: (
		target: GitHubTarget,
		ref: string,
	): Effect.Effect<Uint8Array, HostError> => fetchZipball(api, target, ref),
	createReview: (
		target: GitHubTarget,
		body: CreateReviewBody,
	): Effect.Effect<CreatedReviewOutput, HostError> =>
		postReview(api, target, body),
});

export type { GitHubClient };
export { createGitHubClient };
