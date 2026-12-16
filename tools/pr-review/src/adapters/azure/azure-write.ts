import { Effect } from "effect";
import type { LedgerDocument } from "../../domain/index.ts";
import type {
	Attachment,
	GitPullRequestCommentThread,
	IdentityRefWithVote,
} from "../../generated/adapters/azure/client.g.ts";
import {
	API_VERSION,
	checkCreated,
	checkOk,
	type GeneratedAzureApi,
} from "./azure-http.ts";

type AzureCoords = readonly [string, string, string, number];

const postThread = (
	[api, init]: readonly [GeneratedAzureApi, RequestInit],
	[org, proj, repo, prId]: AzureCoords,
	body: GitPullRequestCommentThread,
): Effect.Effect<GitPullRequestCommentThread, Error> =>
	checkOk(() =>
		api.pullRequestThreadsCreate(
			org,
			proj,
			repo,
			prId,
			body,
			API_VERSION,
			init,
		),
	).pipe(Effect.map((res) => res.data));

const postAttachment = (
	[api, init]: readonly [GeneratedAzureApi, RequestInit],
	[org, proj, repo, prId]: AzureCoords,
	ledger: LedgerDocument,
): Effect.Effect<Attachment, Error> =>
	checkCreated(() =>
		ledger.fold((fileName, content) =>
			api.pullRequestAttachmentsCreate(
				org,
				proj,
				repo,
				prId,
				fileName,
				new Blob([content], { type: "application/octet-stream" }),
				API_VERSION,
				init,
			),
		),
	).pipe(Effect.map((res) => res.data));

const putVote = (
	[api, init]: readonly [GeneratedAzureApi, RequestInit],
	[org, proj, repo, prId]: AzureCoords,
	[reviewerId, vote]: readonly [string, IdentityRefWithVote],
): Effect.Effect<void, Error> =>
	checkOk(() =>
		api.pullRequestReviewersCreatePullRequestReviewer(
			org,
			proj,
			repo,
			prId,
			reviewerId,
			vote,
			API_VERSION,
			init,
		),
	).pipe(Effect.asVoid);

export { postAttachment, postThread, putVote };
