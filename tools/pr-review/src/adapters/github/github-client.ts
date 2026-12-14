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

type Fetcher = typeof globalThis.fetch;

const GH_TOKEN_KEY = "GH_TOKEN";

const headersFor = (): Record<string, string> => {
	const base: Record<string, string> = {
		accept: "application/vnd.github+json",
		"x-github-api-version": "2022-11-28",
		"user-agent": "thruput-review-tool",
	};
	const token = env[GH_TOKEN_KEY];

	if (token !== undefined && token.length > 0) {
		return { ...base, authorization: `Bearer ${token}` };
	}

	return base;
};

const requestOk = (
	fetcher: Fetcher,
	url: URL,
	init: RequestInit,
): Effect.Effect<Response, HostError> =>
	Effect.tryPromise({
		try: () => fetcher(url, init),
		catch: hostFailure,
	}).pipe(Effect.filterOrFail((res) => res.ok, hostFailure));

const readJson = <T>(
	res: Response,
	decode: (text: string) => T,
): Effect.Effect<T, HostError> =>
	Effect.tryPromise({
		try: async () => decode(await res.text()),
		catch: hostFailure,
	});

const fetchPull = (
	fetcher: Fetcher,
	target: GitHubTarget,
): Effect.Effect<PullSnapshot, HostError> =>
	requestOk(fetcher, target.pullRequest(), { headers: headersFor() }).pipe(
		Effect.flatMap((res) =>
			readJson(res, (text) => PullsGetResponse.decode(JSON.parse(text))),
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

const fetchReviews = (
	fetcher: Fetcher,
	target: GitHubTarget,
): Effect.Effect<readonly ReviewEntry[], HostError> =>
	requestOk(fetcher, target.reportUrl(), { headers: headersFor() }).pipe(
		Effect.flatMap((res) =>
			readJson(res, (text) =>
				PullsListReviewsResponse.decode(JSON.parse(text)),
			),
		),
		Effect.map((wire) =>
			wire.map((entry) => ({
				state: entry.state,
				commitId: entry.commit_id ?? "",
				body: entry.body,
			})),
		),
	);

const fetchZipball = (
	fetcher: Fetcher,
	target: GitHubTarget,
	ref: string,
): Effect.Effect<Uint8Array, HostError> =>
	requestOk(fetcher, target.zipballUrl(ref), { headers: headersFor() }).pipe(
		Effect.flatMap((res) =>
			Effect.tryPromise({
				try: async () =>
					stripTopDirectory(new Uint8Array(await res.arrayBuffer())),
				catch: hostFailure,
			}),
		),
	);

const postReview = (
	fetcher: Fetcher,
	target: GitHubTarget,
	body: CreateReviewBody,
): Effect.Effect<CreatedReviewOutput, HostError> =>
	Effect.try({
		try: () => JSON.stringify(PullsCreateReviewBody.encode(body)),
		catch: hostFailure,
	}).pipe(
		Effect.flatMap((encoded) =>
			requestOk(fetcher, target.reportUrl(), {
				method: "POST",
				headers: { ...headersFor(), "content-type": "application/json" },
				body: encoded,
			}),
		),
		Effect.flatMap((res) =>
			readJson(res, (text) =>
				PullsCreateReviewResponse.decode(JSON.parse(text)),
			),
		),
	);

const createGitHubClient = (
	fetcher: Fetcher = globalThis.fetch,
): GitHubClient => ({
	getPull: (target: GitHubTarget): Effect.Effect<PullSnapshot, HostError> =>
		fetchPull(fetcher, target),
	listReviews: (
		target: GitHubTarget,
	): Effect.Effect<readonly ReviewEntry[], HostError> =>
		fetchReviews(fetcher, target),
	downloadZipball: (
		target: GitHubTarget,
		ref: string,
	): Effect.Effect<Uint8Array, HostError> => fetchZipball(fetcher, target, ref),
	createReview: (
		target: GitHubTarget,
		body: CreateReviewBody,
	): Effect.Effect<CreatedReviewOutput, HostError> =>
		postReview(fetcher, target, body),
});

export type { GitHubClient };
export { createGitHubClient };
