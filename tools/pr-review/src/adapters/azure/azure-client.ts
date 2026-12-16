import { Effect } from "effect";
import type {
	Attachment,
	GitPullRequest,
	GitPullRequestCommentThread,
	IdentityRefWithVote,
	PullRequestThreadsList200,
} from "../../generated/adapters/azure/client.g.ts";
import {
	API_VERSION,
	checkOk,
	type GeneratedAzureApi,
	generatedApi,
	itemsParams,
} from "./azure-http.ts";
import { postAttachment, postThread, putVote } from "./azure-write.ts";

type AzureCoords = readonly [string, string, string, number];

interface AzureClient {
	readonly getPull: (
		coords: AzureCoords,
	) => Effect.Effect<GitPullRequest, Error>;
	readonly listThreads: (
		coords: AzureCoords,
	) => Effect.Effect<PullRequestThreadsList200, Error>;
	readonly downloadZipball: (
		coords: AzureCoords,
		sha: string,
	) => Effect.Effect<Uint8Array, Error>;
	readonly createThread: (
		coords: AzureCoords,
		body: GitPullRequestCommentThread,
	) => Effect.Effect<GitPullRequestCommentThread, Error>;
	readonly createAttachment: (
		coords: AzureCoords,
		attachment: readonly [string, string],
	) => Effect.Effect<Attachment, Error>;
	readonly castVote: (
		coords: AzureCoords,
		reviewerId: string,
		vote: IdentityRefWithVote,
	) => Effect.Effect<void, Error>;
}

const fetchZipball = (
	api: GeneratedAzureApi,
	[org, proj, repo]: AzureCoords,
	sha: string,
): Effect.Effect<Uint8Array, Error> =>
	checkOk((init) =>
		api.itemsList(org, proj, repo, itemsParams(sha), init),
	).pipe(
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
	api: GeneratedAzureApi,
	[org, proj, repo, prId]: AzureCoords,
): Effect.Effect<GitPullRequest, Error> =>
	checkOk((init) =>
		api.pullRequestsGetPullRequest(org, proj, repo, prId, API_VERSION, init),
	).pipe(Effect.map((res) => res.data));

const fetchThreads = (
	api: GeneratedAzureApi,
	[org, proj, repo, prId]: AzureCoords,
): Effect.Effect<PullRequestThreadsList200, Error> =>
	checkOk((init) =>
		api.pullRequestThreadsList(org, proj, repo, prId, API_VERSION, init),
	).pipe(Effect.map((res) => res.data));

const createAzureClient = (
	api: GeneratedAzureApi = generatedApi,
): AzureClient => ({
	getPull: (coords: AzureCoords): Effect.Effect<GitPullRequest, Error> =>
		fetchPull(api, coords),
	listThreads: (
		coords: AzureCoords,
	): Effect.Effect<PullRequestThreadsList200, Error> =>
		fetchThreads(api, coords),
	downloadZipball: (
		coords: AzureCoords,
		sha: string,
	): Effect.Effect<Uint8Array, Error> => fetchZipball(api, coords, sha),
	createThread: (
		coords: AzureCoords,
		body: GitPullRequestCommentThread,
	): Effect.Effect<GitPullRequestCommentThread, Error> =>
		postThread(api, coords, body),
	createAttachment: (
		coords: AzureCoords,
		attachment: readonly [string, string],
	): Effect.Effect<Attachment, Error> =>
		postAttachment(api, coords, attachment),
	castVote: (
		coords: AzureCoords,
		reviewerId: string,
		vote: IdentityRefWithVote,
	): Effect.Effect<void, Error> => putVote(api, coords, [reviewerId, vote]),
});

export type { AzureClient };
export { createAzureClient };
