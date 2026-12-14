import { Effect } from "effect";
import type {
	ConnectionData,
	CreatedThread,
	CreateThreadBody,
	VoteBody,
} from "../../generated/adapters/azure/client.g.ts";
import {
	API_VERSION,
	CONNECTION_VERSION,
	checkStatus,
	type GeneratedAzureApi,
	requestInit,
} from "./azure-http.ts";

type AzureCoords = readonly [string, string, string, number];

const postThread = (
	api: GeneratedAzureApi,
	[org, proj, repo, prId]: AzureCoords,
	body: CreateThreadBody,
): Effect.Effect<CreatedThread, Error> =>
	checkStatus(() =>
		api.pullRequestThreadsCreate(
			org,
			proj,
			repo,
			prId,
			body,
			API_VERSION,
			requestInit(),
		),
	).pipe(Effect.map((res) => res.data));

const fetchConnectionData = (
	api: GeneratedAzureApi,
	[org]: AzureCoords,
): Effect.Effect<ConnectionData, Error> =>
	checkStatus(() =>
		api.connectionDataGet(org, CONNECTION_VERSION, requestInit()),
	).pipe(Effect.map((res) => res.data));

const putVote = (
	api: GeneratedAzureApi,
	[org, proj, repo, prId]: AzureCoords,
	[reviewerId, vote]: readonly [string, VoteBody],
): Effect.Effect<void, Error> =>
	checkStatus(() =>
		api.pullRequestReviewersVote(
			org,
			proj,
			repo,
			prId,
			reviewerId,
			vote,
			API_VERSION,
			requestInit(),
		),
	).pipe(Effect.asVoid);

export { fetchConnectionData, postThread, putVote };
