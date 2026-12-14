import { Effect } from "effect";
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

type AzureCoords = readonly [string, string, string, number];

interface AzureClient {
	readonly getPull: (
		coords: AzureCoords,
	) => Effect.Effect<AzurePullRequest, Error>;
	readonly listThreads: (
		coords: AzureCoords,
	) => Effect.Effect<AzureThreadsList, Error>;
	readonly downloadZipball: (
		coords: AzureCoords,
		sha: string,
	) => Effect.Effect<Uint8Array, Error>;
	readonly createThread: (
		coords: AzureCoords,
		body: CreateThreadBody,
	) => Effect.Effect<CreatedThread, Error>;
	readonly getConnectionData: (
		coords: AzureCoords,
	) => Effect.Effect<ConnectionData, Error>;
	readonly castVote: (
		coords: AzureCoords,
		reviewerId: string,
		vote: VoteBody,
	) => Effect.Effect<void, Error>;
}

const fetchZipball = (
	api: GeneratedAzureApi,
	[org, proj, repo]: AzureCoords,
	sha: string,
): Effect.Effect<Uint8Array, Error> =>
	checkStatus(() =>
		api.itemsGet(org, proj, repo, itemsParams(sha), requestInit()),
	).pipe(
		Effect.flatMap((res) =>
			Effect.tryPromise({
				try: async () => new Uint8Array(await res.data.arrayBuffer()),
				catch: callError,
			}),
		),
	);

const fetchPull = (
	api: GeneratedAzureApi,
	[org, proj, repo, prId]: AzureCoords,
): Effect.Effect<AzurePullRequest, Error> =>
	checkStatus(() =>
		api.pullRequestsGet(org, proj, repo, prId, API_VERSION, requestInit()),
	).pipe(Effect.map((res) => res.data));

const fetchThreads = (
	api: GeneratedAzureApi,
	[org, proj, repo, prId]: AzureCoords,
): Effect.Effect<AzureThreadsList, Error> =>
	checkStatus(() =>
		api.pullRequestThreadsList(
			org,
			proj,
			repo,
			prId,
			API_VERSION,
			requestInit(),
		),
	).pipe(Effect.map((res) => res.data));

const createAzureClient = (
	api: GeneratedAzureApi = generatedApi,
): AzureClient => ({
	getPull: (coords: AzureCoords): Effect.Effect<AzurePullRequest, Error> =>
		fetchPull(api, coords),
	listThreads: (coords: AzureCoords): Effect.Effect<AzureThreadsList, Error> =>
		fetchThreads(api, coords),
	downloadZipball: (
		coords: AzureCoords,
		sha: string,
	): Effect.Effect<Uint8Array, Error> => fetchZipball(api, coords, sha),
	createThread: (
		coords: AzureCoords,
		body: CreateThreadBody,
	): Effect.Effect<CreatedThread, Error> => postThread(api, coords, body),
	getConnectionData: (
		coords: AzureCoords,
	): Effect.Effect<ConnectionData, Error> => fetchConnectionData(api, coords),
	castVote: (
		coords: AzureCoords,
		reviewerId: string,
		vote: VoteBody,
	): Effect.Effect<void, Error> => putVote(api, coords, [reviewerId, vote]),
});

export type { AzureClient };
export { createAzureClient };
