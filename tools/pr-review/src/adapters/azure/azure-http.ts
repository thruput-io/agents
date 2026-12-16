import { Effect } from "effect";
import type { CommitSha } from "../../domain/index.ts";
import {
	ItemsListRecursionLevel,
	ItemsListVersionDescriptorVersionType,
	itemsList,
	pullRequestAttachmentsCreate,
	pullRequestReviewersCreatePullRequestReviewer,
	pullRequestsGetPullRequest,
	pullRequestThreadsCreate,
} from "../../generated/adapters/azure/client.g.ts";

interface GeneratedAzureApi {
	readonly pullRequestsGetPullRequest: typeof pullRequestsGetPullRequest;
	readonly itemsList: typeof itemsList;
	readonly pullRequestThreadsCreate: typeof pullRequestThreadsCreate;
	readonly pullRequestAttachmentsCreate: typeof pullRequestAttachmentsCreate;
	readonly pullRequestReviewersCreatePullRequestReviewer: typeof pullRequestReviewersCreatePullRequestReviewer;
}

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_ACCEPTED = 202;
const API_VERSION = { "api-version": "7.1" } as const;

const generatedApi: GeneratedAzureApi = {
	pullRequestsGetPullRequest,
	itemsList,
	pullRequestThreadsCreate,
	pullRequestAttachmentsCreate,
	pullRequestReviewersCreatePullRequestReviewer,
};

const itemsParams = (commit: CommitSha): Parameters<typeof itemsList>[3] =>
	commit.fold((sha) => ({
		...API_VERSION,
		scopePath: "/",
		recursionLevel: ItemsListRecursionLevel.full,
		$format: "zip",
		"versionDescriptor.version": sha,
		"versionDescriptor.versionType":
			ItemsListVersionDescriptorVersionType.commit,
		zipForUnix: true,
	}));

const httpError = (status: number): Error =>
	new Error(`Azure DevOps HTTP ${status}`);

const checkOk = <R extends { readonly status: number }>(
	call: () => Promise<R>,
): Effect.Effect<Extract<R, { readonly status: 200 }>, Error> =>
	Effect.tryPromise(call).pipe(
		Effect.filterOrFail(
			(res): res is Extract<R, { readonly status: 200 }> =>
				res.status === HTTP_OK,
			(res) => httpError(res.status),
		),
	);

const checkCreated = <R extends { readonly status: number }>(
	call: () => Promise<R>,
): Effect.Effect<Extract<R, { readonly status: 201 | 202 }>, Error> =>
	Effect.tryPromise(call).pipe(
		Effect.filterOrFail(
			(res): res is Extract<R, { readonly status: 201 | 202 }> =>
				res.status === HTTP_CREATED || res.status === HTTP_ACCEPTED,
			(res) => httpError(res.status),
		),
	);

export type { GeneratedAzureApi };
export { API_VERSION, checkCreated, checkOk, generatedApi, itemsParams };
