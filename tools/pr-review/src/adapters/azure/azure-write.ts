import { Effect } from "effect";
import type { AzureTarget } from "../../codecs/adapters/azure-address.ts";
import type { HostError } from "../../domain/index.ts";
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

const postThread = (
	api: GeneratedAzureApi,
	target: AzureTarget,
	body: CreateThreadBody,
): Effect.Effect<CreatedThread, HostError> => {
	const [org, proj, repo, prId] = target.coordinates();

	return checkStatus(() =>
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
};

const fetchConnectionData = (
	api: GeneratedAzureApi,
	target: AzureTarget,
): Effect.Effect<ConnectionData, HostError> => {
	const [org] = target.coordinates();

	return checkStatus(() =>
		api.connectionDataGet(org, CONNECTION_VERSION, requestInit()),
	).pipe(Effect.map((res) => res.data));
};

const putVote = (
	api: GeneratedAzureApi,
	target: AzureTarget,
	[reviewerId, vote]: readonly [string, VoteBody],
): Effect.Effect<void, HostError> => {
	const [org, proj, repo, prId] = target.coordinates();

	return checkStatus(() =>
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
};

export { fetchConnectionData, postThread, putVote };
