import { Effect } from "effect";
import {
	ItemsListRecursionLevel,
	ItemsListVersionDescriptorVersionType,
	itemsList,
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

const toBlob = (
	data: Awaited<ReturnType<typeof itemsList>>["data"],
): Effect.Effect<Blob, Error> => {
	if (data instanceof Blob) {
		return Effect.succeed(data);
	}
	return Effect.fail(new Error("Expected Blob response from Azure DevOps"));
};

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

const downloadAzureZip = (
	[org, proj, repo]: readonly [string, string, string],
	sha: string,
	init: RequestInit,
): Effect.Effect<Uint8Array, Error> =>
	Effect.tryPromise(() =>
		itemsList(
			org,
			proj,
			repo,
			{
				...API_VERSION,
				scopePath: "/",
				recursionLevel: ItemsListRecursionLevel.full,
				$format: "zip",
				"versionDescriptor.version": sha,
				"versionDescriptor.versionType":
					ItemsListVersionDescriptorVersionType.commit,
			},
			init,
		),
	).pipe(
		Effect.flatMap((res) => toBlob(res.data)),
		Effect.flatMap((blob) =>
			Effect.tryPromise(async () => new Uint8Array(await blob.arrayBuffer())),
		),
	);

const uploadAzureAttachment = (
	[org, proj, repo, prId]: AzureCoords,
	[fileName, content]: readonly [string, string],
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
			org,
			proj,
			repo,
			prId,
			fileName,
			new Blob([content]),
			API_VERSION,
			init,
		),
	).pipe(
		Effect.flatMap((res) => {
			if (res.status === HTTP_CREATED || res.status === HTTP_ACCEPTED) {
				return Effect.succeed(res.data);
			}
			return Effect.fail(new Error(`Azure DevOps HTTP ${res.status}`));
		}),
	);

const publishAzureThreadsAndVote = (
	[org, proj, repo, prId]: AzureCoords,
	[threads, reviewerId, vote]: readonly [
		readonly Parameters<typeof pullRequestThreadsCreate>[4][],
		string,
		Parameters<typeof pullRequestReviewersCreatePullRequestReviewer>[5],
	],
	init: RequestInit,
): Effect.Effect<void, Error> => {
	const sendThread = (
		body: Parameters<typeof pullRequestThreadsCreate>[4],
	): Effect.Effect<
		Awaited<ReturnType<typeof pullRequestThreadsCreate>>,
		Error
	> =>
		Effect.tryPromise(() =>
			pullRequestThreadsCreate(org, proj, repo, prId, body, API_VERSION, init),
		);
	return Effect.all(threads.map(sendThread), {
		concurrency: Number.POSITIVE_INFINITY,
	}).pipe(
		Effect.flatMap(() =>
			Effect.tryPromise(() =>
				pullRequestReviewersCreatePullRequestReviewer(
					org,
					proj,
					repo,
					prId,
					reviewerId,
					vote,
					API_VERSION,
					init,
				),
			),
		),
		Effect.asVoid,
	);
};

export type { AzureCoords };
export {
	downloadAzureZip,
	getAzurePull,
	publishAzureThreadsAndVote,
	uploadAzureAttachment,
};
