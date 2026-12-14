import { Effect } from "effect";
import type { AzureTarget } from "../../codecs/adapters/azure-address.ts";
import { hostFailure } from "../../codecs/adapters/azure-change.ts";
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
import { type Fetcher, headersFor, readJson, requestOk } from "./azure-http.ts";

const postThread = (
	fetcher: Fetcher,
	target: AzureTarget,
	body: CreateThreadBody,
): Effect.Effect<CreatedThreadOutput, HostError> =>
	Effect.try({
		try: () => JSON.stringify(PullRequestThreadsCreateBody.encode(body)),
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
				PullRequestThreadsCreateResponse.decode(JSON.parse(text)),
			),
		),
	);

const fetchReviewerId = (
	fetcher: Fetcher,
	target: AzureTarget,
): Effect.Effect<string, HostError> =>
	requestOk(fetcher, target.connectionDataUrl(), {
		headers: headersFor(),
	}).pipe(
		Effect.flatMap((res) =>
			readJson(res, (text) =>
				ConnectionDataGetResponse.decode(JSON.parse(text)),
			),
		),
		Effect.map((wire) => wire.authenticatedUser.id),
	);

const putVote = (
	fetcher: Fetcher,
	target: AzureTarget,
	[reviewerId, vote]: readonly [string, VoteBody],
): Effect.Effect<void, HostError> =>
	Effect.try({
		try: () => JSON.stringify(PullRequestReviewersVoteBody.encode(vote)),
		catch: hostFailure,
	}).pipe(
		Effect.flatMap((encoded) =>
			requestOk(fetcher, target.voteUrl(reviewerId), {
				method: "PUT",
				headers: { ...headersFor(), "content-type": "application/json" },
				body: encoded,
			}),
		),
		Effect.asVoid,
	);

export { fetchReviewerId, postThread, putVote };
