import { Effect } from "effect";
import {
	type GitCommitRef,
	type GitPullRequestCommentThread,
	getItemsListUrl,
	type IdentityRefWithVote,
	ItemsListRecursionLevel,
	ItemsListVersionDescriptorVersionType,
	pullRequestAttachmentsCreate,
	pullRequestReviewersCreatePullRequestReviewer,
	pullRequestsGetPullRequest,
	pullRequestThreadsCreate,
} from "../../generated/adapters/azure/client.g.ts";

type AzureCoords = readonly [string, string, string, number];

const API_VERSION = { "api-version": "7.1" } as const;
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_ACCEPTED = 202;

const getAzurePull = (
	[org, proj, repo, prId]: AzureCoords,
	init: RequestInit,
): Effect.Effect<
	Extract<
		Awaited<ReturnType<typeof pullRequestsGetPullRequest>>,
		{ readonly status: 200 }
	>["data"],
	Error
> =>
	Effect.tryPromise(() =>
		pullRequestsGetPullRequest(org, proj, repo, prId, API_VERSION, init),
	).pipe(
		Effect.flatMap((res) => {
			if (res.status === HTTP_OK) {
				return Effect.succeed(res.data);
			}
			return Effect.fail(new Error(`Azure DevOps HTTP ${res.status}`));
		}),
	);

const readOkBlob = (res: Response): Effect.Effect<Blob, Error> => {
	if (!res.ok) {
		return Effect.fail(new Error(res.statusText));
	}
	return Effect.tryPromise(() => res.blob());
};

const downloadAzureZip = (
	repoCoords: readonly [string, string, string],
	commit: GitCommitRef,
	init: RequestInit,
): Effect.Effect<Uint8Array, Error> =>
	Effect.fromNullishOr(commit.commitId).pipe(
		Effect.flatMap((version) =>
			Effect.tryPromise(() =>
				fetch(
					getItemsListUrl(repoCoords[0], repoCoords[1], repoCoords[2], {
						...API_VERSION,
						scopePath: "/",
						recursionLevel: ItemsListRecursionLevel.full,
						$format: "zip",
						"versionDescriptor.version": version,
						"versionDescriptor.versionType":
							ItemsListVersionDescriptorVersionType.commit,
					}),
					init,
				),
			),
		),
		Effect.flatMap(readOkBlob),
		Effect.flatMap((blob) =>
			Effect.tryPromise(async () => new Uint8Array(await blob.arrayBuffer())),
		),
	);

const uploadAzureAttachment = (
	coords: AzureCoords,
	pair: readonly [string, string],
	init: RequestInit,
): Effect.Effect<
	Extract<
		Awaited<ReturnType<typeof pullRequestAttachmentsCreate>>,
		{ readonly status: 201 | 202 }
	>["data"],
	Error
> =>
	Effect.tryPromise(() =>
		pullRequestAttachmentsCreate(
			coords[0],
			coords[1],
			coords[2],
			coords[3],
			pair[0],
			new Blob([pair[1]]),
			API_VERSION,
			init,
		),
	).pipe(
		Effect.flatMap((res) => {
			if ([HTTP_CREATED, HTTP_ACCEPTED].some((code) => code === res.status)) {
				return Effect.succeed(res.data);
			}
			return Effect.fail(new Error(`Azure DevOps HTTP ${res.status}`));
		}),
	);

const createAzureThreads = (
	coords: AzureCoords,
	threads: readonly GitPullRequestCommentThread[],
	init: RequestInit,
): Effect.Effect<void, Error> =>
	Effect.all(
		threads.map((body) =>
			Effect.tryPromise(() =>
				pullRequestThreadsCreate(
					coords[0],
					coords[1],
					coords[2],
					coords[3],
					body,
					API_VERSION,
					init,
				),
			),
		),
		{ concurrency: Number.POSITIVE_INFINITY },
	).pipe(Effect.asVoid);

const publishAzureThreadsAndVote = (
	coords: AzureCoords,
	payload: readonly [
		readonly GitPullRequestCommentThread[],
		string,
		IdentityRefWithVote,
	],
	init: RequestInit,
): Effect.Effect<void, Error> =>
	createAzureThreads(coords, payload[0], init).pipe(
		Effect.flatMap(() =>
			Effect.tryPromise(() =>
				pullRequestReviewersCreatePullRequestReviewer(
					coords[0],
					coords[1],
					coords[2],
					coords[3],
					payload[1],
					payload[2],
					API_VERSION,
					init,
				),
			),
		),
		Effect.asVoid,
	);

export type { AzureCoords };
export {
	downloadAzureZip,
	getAzurePull,
	publishAzureThreadsAndVote,
	uploadAzureAttachment,
};
