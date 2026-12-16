import { Effect } from "effect";
import type { CommitSha, LedgerDocument } from "../../domain/index.ts";
import type {
	Attachment,
	GitPullRequest,
	GitPullRequestCommentThread,
	IdentityRefWithVote,
} from "../../generated/adapters/azure/client.g.ts";
import {
	API_VERSION,
	checkOk,
	type GeneratedAzureApi,
	generatedApi,
	itemsParams,
} from "./azure-http.ts";
import type { AzureToken } from "./azure-token.ts";
import { postAttachment, postThread, putVote } from "./azure-write.ts";

type AzureCoords = readonly [string, string, string, number];

interface AzureClient {
	readonly getPull: (
		coords: AzureCoords,
	) => Effect.Effect<GitPullRequest, Error>;
	readonly downloadZipball: (
		coords: AzureCoords,
		sha: CommitSha,
	) => Effect.Effect<Uint8Array, Error>;
	readonly createThread: (
		coords: AzureCoords,
		body: GitPullRequestCommentThread,
	) => Effect.Effect<GitPullRequestCommentThread, Error>;
	readonly createAttachment: (
		coords: AzureCoords,
		ledger: LedgerDocument,
	) => Effect.Effect<Attachment, Error>;
	readonly castVote: (
		coords: AzureCoords,
		reviewerId: string,
		vote: IdentityRefWithVote,
	) => Effect.Effect<void, Error>;
}

const fetchZipball = (
	[api, init]: readonly [GeneratedAzureApi, RequestInit],
	[org, proj, repo]: AzureCoords,
	sha: CommitSha,
): Effect.Effect<Uint8Array, Error> =>
	checkOk(() => api.itemsList(org, proj, repo, itemsParams(sha), init)).pipe(
		Effect.flatMap((res) =>
			Effect.tryPromise(async () => {
				if (res.data instanceof Blob) {
					return new Uint8Array(await res.data.arrayBuffer());
				}
				return new TextEncoder().encode(String(res.data));
			}),
		),
	);

const fetchPull = (
	[api, init]: readonly [GeneratedAzureApi, RequestInit],
	[org, proj, repo, prId]: AzureCoords,
): Effect.Effect<GitPullRequest, Error> =>
	checkOk(() =>
		api.pullRequestsGetPullRequest(org, proj, repo, prId, API_VERSION, init),
	).pipe(Effect.map((res) => res.data));

const createAzureClient = (
	token: AzureToken,
	api: GeneratedAzureApi = generatedApi,
): AzureClient => {
	const transport: readonly [GeneratedAzureApi, RequestInit] = [
		api,
		token.requestInit(),
	];
	return {
		getPull: (coords: AzureCoords): Effect.Effect<GitPullRequest, Error> =>
			fetchPull(transport, coords),
		downloadZipball: (
			coords: AzureCoords,
			sha: CommitSha,
		): Effect.Effect<Uint8Array, Error> => fetchZipball(transport, coords, sha),
		createThread: (
			coords: AzureCoords,
			body: GitPullRequestCommentThread,
		): Effect.Effect<GitPullRequestCommentThread, Error> =>
			postThread(transport, coords, body),
		createAttachment: (
			coords: AzureCoords,
			ledger: LedgerDocument,
		): Effect.Effect<Attachment, Error> =>
			postAttachment(transport, coords, ledger),
		castVote: (
			coords: AzureCoords,
			reviewerId: string,
			vote: IdentityRefWithVote,
		): Effect.Effect<void, Error> =>
			putVote(transport, coords, [reviewerId, vote]),
	};
};

export type { AzureClient };
export { createAzureClient };
