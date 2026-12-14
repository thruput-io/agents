import { Effect } from "effect";
import type { AzureTarget } from "../../codecs/adapters/azure-address.ts";
import type { HostError } from "../../domain/index.ts";
import {
	ConnectionDataGetResponse,
	type CreatedThreadOutput,
	type CreateThreadBody,
	PullRequestReviewersVoteBody,
	PullRequestThreadsCreateBody,
	PullRequestThreadsCreateResponse,
	type VoteBody,
} from "../../generated/adapters/azure/azure.g.ts";
import {
	API_VERSION,
	CONNECTION_VERSION,
	checkStatus,
	decodeWith,
	type GeneratedAzureApi,
	requestInit,
} from "./azure-http.ts";

const postThread = (
	api: GeneratedAzureApi,
	target: AzureTarget,
	body: CreateThreadBody,
): Effect.Effect<CreatedThreadOutput, HostError> => {
	const [org, proj, repo, prId] = target.coordinates();

	return decodeWith(() => PullRequestThreadsCreateBody.encode(body)).pipe(
		Effect.flatMap((encoded) =>
			checkStatus(() =>
				api.pullRequestThreadsCreate(
					org,
					proj,
					repo,
					prId,
					encoded,
					API_VERSION,
					requestInit(),
				),
			),
		),
		Effect.flatMap((res) =>
			decodeWith(() => PullRequestThreadsCreateResponse.decode(res.data)),
		),
	);
};

const fetchReviewerId = (
	api: GeneratedAzureApi,
	target: AzureTarget,
): Effect.Effect<string, HostError> => {
	const [org] = target.coordinates();

	return checkStatus(() =>
		api.connectionDataGet(org, CONNECTION_VERSION, requestInit()),
	).pipe(
		Effect.flatMap((res) =>
			decodeWith(() => ConnectionDataGetResponse.decode(res.data)),
		),
		Effect.map((wire) => wire.authenticatedUser.id),
	);
};

const putVote = (
	api: GeneratedAzureApi,
	target: AzureTarget,
	[reviewerId, vote]: readonly [string, VoteBody],
): Effect.Effect<void, HostError> => {
	const [org, proj, repo, prId] = target.coordinates();

	return decodeWith(() => PullRequestReviewersVoteBody.encode(vote)).pipe(
		Effect.flatMap((encoded) =>
			checkStatus(() =>
				api.pullRequestReviewersVote(
					org,
					proj,
					repo,
					prId,
					reviewerId,
					encoded,
					API_VERSION,
					requestInit(),
				),
			),
		),
		Effect.asVoid,
	);
};

export { fetchReviewerId, postThread, putVote };
