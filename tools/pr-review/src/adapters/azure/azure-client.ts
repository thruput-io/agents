import { Effect } from "effect";
import type { AzureTarget } from "../../codecs/adapters/azure-address.ts";
import type {
	AzurePullRequest,
	AzureThreadsList,
	ConnectionData,
	CreatedThread,
	CreateThreadBody,
	VoteBody,
} from "../../generated/adapters/azure/client.g.ts";
import {
	API_VERSION,
	callError,
	checkStatus,
	type GeneratedAzureApi,
	generatedApi,
	itemsParams,
	requestInit,
} from "./azure-http.ts";
import { fetchConnectionData, postThread, putVote } from "./azure-write.ts";

interface AzureClient {
	readonly getPull: (
		target: AzureTarget,
	) => Effect.Effect<AzurePullRequest, Error>;
	readonly listThreads: (
		target: AzureTarget,
	) => Effect.Effect<AzureThreadsList, Error>;
	readonly downloadZipball: (
		target: AzureTarget,
		sha: string,
	) => Effect.Effect<Uint8Array, Error>;
	readonly createThread: (
		target: AzureTarget,
		body: CreateThreadBody,
	) => Effect.Effect<CreatedThread, Error>;
	readonly getConnectionData: (
		target: AzureTarget,
	) => Effect.Effect<ConnectionData, Error>;
	readonly castVote: (
		target: AzureTarget,
		reviewerId: string,
		vote: VoteBody,
	) => Effect.Effect<void, Error>;
}

const fetchZipball = (
	api: GeneratedAzureApi,
	target: AzureTarget,
	sha: string,
): Effect.Effect<Uint8Array, Error> => {
	const [org, proj, repo] = target.coordinates();

	return checkStatus(() =>
		api.itemsGet(org, proj, repo, itemsParams(sha), requestInit()),
	).pipe(
		Effect.flatMap((res) =>
			Effect.tryPromise({
				try: async () => new Uint8Array(await res.data.arrayBuffer()),
				catch: callError,
			}),
		),
	);
};

const fetchPull = (
	api: GeneratedAzureApi,
	target: AzureTarget,
): Effect.Effect<AzurePullRequest, Error> => {
	const [org, proj, repo, prId] = target.coordinates();
	return checkStatus(() =>
		api.pullRequestsGet(org, proj, repo, prId, API_VERSION, requestInit()),
	).pipe(Effect.map((res) => res.data));
};

const fetchThreads = (
	api: GeneratedAzureApi,
	target: AzureTarget,
): Effect.Effect<AzureThreadsList, Error> => {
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
	).pipe(Effect.map((res) => res.data));
};

const createAzureClient = (
	api: GeneratedAzureApi = generatedApi,
): AzureClient => ({
	getPull: (target: AzureTarget): Effect.Effect<AzurePullRequest, Error> =>
		fetchPull(api, target),
	listThreads: (target: AzureTarget): Effect.Effect<AzureThreadsList, Error> =>
		fetchThreads(api, target),
	downloadZipball: (
		target: AzureTarget,
		sha: string,
	): Effect.Effect<Uint8Array, Error> => fetchZipball(api, target, sha),
	createThread: (
		target: AzureTarget,
		body: CreateThreadBody,
	): Effect.Effect<CreatedThread, Error> => postThread(api, target, body),
	getConnectionData: (
		target: AzureTarget,
	): Effect.Effect<ConnectionData, Error> => fetchConnectionData(api, target),
	castVote: (
		target: AzureTarget,
		reviewerId: string,
		vote: VoteBody,
	): Effect.Effect<void, Error> => putVote(api, target, [reviewerId, vote]),
});

export type { AzureClient };
export { createAzureClient };
