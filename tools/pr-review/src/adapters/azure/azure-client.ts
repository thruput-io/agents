import { Effect } from "effect";
import type { AzureTarget } from "../../codecs/adapters/azure-address.ts";
import {
	type AzurePullSnapshot,
	type AzureThreadEntry,
	hostFailure,
} from "../../codecs/adapters/azure-change.ts";
import type { HostError } from "../../domain/index.ts";
import {
	type CreatedThreadOutput,
	type CreateThreadBody,
	PullRequestsGetResponse,
	PullRequestThreadsListResponse,
	type VoteBody,
} from "../../generated/adapters/azure/azure.g.ts";
import { type Fetcher, headersFor, readJson, requestOk } from "./azure-http.ts";
import { fetchReviewerId, postThread, putVote } from "./azure-write.ts";

interface AzureClient {
	readonly getPull: (
		target: AzureTarget,
	) => Effect.Effect<AzurePullSnapshot, HostError>;
	readonly listThreads: (
		target: AzureTarget,
	) => Effect.Effect<readonly AzureThreadEntry[], HostError>;
	readonly downloadZipball: (
		target: AzureTarget,
		sha: string,
	) => Effect.Effect<Uint8Array, HostError>;
	readonly createThread: (
		target: AzureTarget,
		body: CreateThreadBody,
	) => Effect.Effect<CreatedThreadOutput, HostError>;
	readonly getReviewerId: (
		target: AzureTarget,
	) => Effect.Effect<string, HostError>;
	readonly castVote: (
		target: AzureTarget,
		reviewerId: string,
		vote: VoteBody,
	) => Effect.Effect<void, HostError>;
}

const fetchPull = (
	fetcher: Fetcher,
	target: AzureTarget,
): Effect.Effect<AzurePullSnapshot, HostError> =>
	requestOk(fetcher, target.pullRequest(), { headers: headersFor() }).pipe(
		Effect.flatMap((res) =>
			readJson(res, (text) => PullRequestsGetResponse.decode(JSON.parse(text))),
		),
		Effect.map((wire) => ({
			status: wire.status,
			mergeStatus: wire.mergeStatus ?? "",
			baseSha: wire.lastMergeTargetCommit.commitId,
			headSha: wire.lastMergeSourceCommit.commitId,
		})),
	);

const fetchThreads = (
	fetcher: Fetcher,
	target: AzureTarget,
): Effect.Effect<readonly AzureThreadEntry[], HostError> =>
	requestOk(fetcher, target.reportUrl(), { headers: headersFor() }).pipe(
		Effect.flatMap((res) =>
			readJson(res, (text) =>
				PullRequestThreadsListResponse.decode(JSON.parse(text)),
			),
		),
		Effect.map((wire) =>
			wire.value.map((thread) => ({
				deleted: thread.isDeleted === true,
				firstComment: thread.comments[0]?.content ?? "",
			})),
		),
	);

const fetchZipball = (
	fetcher: Fetcher,
	target: AzureTarget,
	sha: string,
): Effect.Effect<Uint8Array, HostError> =>
	requestOk(fetcher, target.zipballUrl(sha), { headers: headersFor() }).pipe(
		Effect.flatMap((res) =>
			Effect.tryPromise({
				try: async () => new Uint8Array(await res.arrayBuffer()),
				catch: hostFailure,
			}),
		),
	);

const createAzureClient = (
	fetcher: Fetcher = globalThis.fetch,
): AzureClient => ({
	getPull: (target: AzureTarget): Effect.Effect<AzurePullSnapshot, HostError> =>
		fetchPull(fetcher, target),
	listThreads: (
		target: AzureTarget,
	): Effect.Effect<readonly AzureThreadEntry[], HostError> =>
		fetchThreads(fetcher, target),
	downloadZipball: (
		target: AzureTarget,
		sha: string,
	): Effect.Effect<Uint8Array, HostError> => fetchZipball(fetcher, target, sha),
	createThread: (
		target: AzureTarget,
		body: CreateThreadBody,
	): Effect.Effect<CreatedThreadOutput, HostError> =>
		postThread(fetcher, target, body),
	getReviewerId: (target: AzureTarget): Effect.Effect<string, HostError> =>
		fetchReviewerId(fetcher, target),
	castVote: (
		target: AzureTarget,
		reviewerId: string,
		vote: VoteBody,
	): Effect.Effect<void, HostError> =>
		putVote(fetcher, target, [reviewerId, vote]),
});

export type { AzureClient };
export { createAzureClient };
