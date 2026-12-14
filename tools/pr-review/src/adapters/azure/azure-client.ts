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
import {
	API_VERSION,
	checkStatus,
	decodeWith,
	type GeneratedAzureApi,
	generatedApi,
	itemsParams,
	requestInit,
} from "./azure-http.ts";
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
	api: GeneratedAzureApi,
	target: AzureTarget,
): Effect.Effect<AzurePullSnapshot, HostError> => {
	const [org, proj, repo, prId] = target.coordinates();

	return checkStatus(() =>
		api.pullRequestsGet(org, proj, repo, prId, API_VERSION, requestInit()),
	).pipe(
		Effect.flatMap((res) =>
			decodeWith(() => PullRequestsGetResponse.decode(res.data)),
		),
		Effect.map((wire) => ({
			status: wire.status,
			mergeStatus: wire.mergeStatus ?? "",
			baseSha: wire.lastMergeTargetCommit.commitId,
			headSha: wire.lastMergeSourceCommit.commitId,
		})),
	);
};

const fetchThreads = (
	api: GeneratedAzureApi,
	target: AzureTarget,
): Effect.Effect<readonly AzureThreadEntry[], HostError> => {
	const [org, proj, repo, prId] = target.coordinates();

	return checkStatus(() =>
		api.pullRequestThreadsList(
			org,
			proj,
			repo,
			prId,
			API_VERSION,
			requestInit(),
		),
	).pipe(
		Effect.flatMap((res) =>
			decodeWith(() => PullRequestThreadsListResponse.decode(res.data)),
		),
		Effect.map((wire) =>
			wire.value.map((thread) => ({
				deleted: thread.isDeleted === true,
				firstComment: thread.comments[0]?.content ?? "",
			})),
		),
	);
};

const fetchZipball = (
	api: GeneratedAzureApi,
	target: AzureTarget,
	sha: string,
): Effect.Effect<Uint8Array, HostError> => {
	const [org, proj, repo] = target.coordinates();

	return checkStatus(() =>
		api.itemsGet(org, proj, repo, itemsParams(sha), requestInit()),
	).pipe(
		Effect.flatMap((res) =>
			Effect.tryPromise({
				try: async () => new Uint8Array(await res.data.arrayBuffer()),
				catch: hostFailure,
			}),
		),
	);
};

const createAzureClient = (
	api: GeneratedAzureApi = generatedApi,
): AzureClient => ({
	getPull: (target: AzureTarget): Effect.Effect<AzurePullSnapshot, HostError> =>
		fetchPull(api, target),
	listThreads: (
		target: AzureTarget,
	): Effect.Effect<readonly AzureThreadEntry[], HostError> =>
		fetchThreads(api, target),
	downloadZipball: (
		target: AzureTarget,
		sha: string,
	): Effect.Effect<Uint8Array, HostError> => fetchZipball(api, target, sha),
	createThread: (
		target: AzureTarget,
		body: CreateThreadBody,
	): Effect.Effect<CreatedThreadOutput, HostError> =>
		postThread(api, target, body),
	getReviewerId: (target: AzureTarget): Effect.Effect<string, HostError> =>
		fetchReviewerId(api, target),
	castVote: (
		target: AzureTarget,
		reviewerId: string,
		vote: VoteBody,
	): Effect.Effect<void, HostError> => putVote(api, target, [reviewerId, vote]),
});

export type { AzureClient };
export { createAzureClient };
