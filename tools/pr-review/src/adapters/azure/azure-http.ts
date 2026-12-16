import { Buffer } from "node:buffer";
import { Config, Effect } from "effect";
import {
	ItemsListRecursionLevel,
	ItemsListVersionDescriptorVersionType,
	itemsList,
	pullRequestAttachmentsCreate,
	pullRequestReviewersCreatePullRequestReviewer,
	pullRequestsGetPullRequest,
	pullRequestThreadsCreate,
	pullRequestThreadsList,
} from "../../generated/adapters/azure/client.g.ts";

interface GeneratedAzureApi {
	readonly pullRequestsGetPullRequest: typeof pullRequestsGetPullRequest;
	readonly pullRequestThreadsList: typeof pullRequestThreadsList;
	readonly itemsList: typeof itemsList;
	readonly pullRequestThreadsCreate: typeof pullRequestThreadsCreate;
	readonly pullRequestAttachmentsCreate: typeof pullRequestAttachmentsCreate;
	readonly pullRequestReviewersCreatePullRequestReviewer: typeof pullRequestReviewersCreatePullRequestReviewer;
}

const ADO_PAT_KEY = "AZURE_DEVOPS_EXT_PAT";
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_ACCEPTED = 202;
const API_VERSION = { "api-version": "7.1" } as const;

const generatedApi: GeneratedAzureApi = {
	pullRequestsGetPullRequest,
	pullRequestThreadsList,
	itemsList,
	pullRequestThreadsCreate,
	pullRequestAttachmentsCreate,
	pullRequestReviewersCreatePullRequestReviewer,
};

const itemsParams = (sha: string): Parameters<typeof itemsList>[3] => ({
	...API_VERSION,
	scopePath: "/",
	recursionLevel: ItemsListRecursionLevel.full,
	$format: "zip",
	"versionDescriptor.version": sha,
	"versionDescriptor.versionType": ItemsListVersionDescriptorVersionType.commit,
	zipForUnix: true,
});

const readConfig: typeof Config.String = Config.String;

const readPat = (): Effect.Effect<string> =>
	Effect.gen(function* loadPat() {
		return yield* readConfig(ADO_PAT_KEY).pipe(Config.withDefault(""));
	}).pipe(Effect.orElseSucceed(() => ""));

const requestInit = (): Effect.Effect<RequestInit> =>
	readPat().pipe(
		Effect.map((pat): RequestInit => {
			const base: Record<string, string> = {
				accept: "application/json",
				"user-agent": "thruput-review-tool",
			};
			if (pat.length > 0) {
				const encoded = Buffer.from(`:${pat}`).toString("base64");
				return { headers: { ...base, authorization: `Basic ${encoded}` } };
			}
			return { headers: base };
		}),
	);

const httpError = (status: number): Error =>
	new Error(`Azure DevOps HTTP ${status}`);

const checkOk = <R extends { readonly status: number }>(
	call: (init: RequestInit) => Promise<R>,
): Effect.Effect<Extract<R, { readonly status: 200 }>, Error> =>
	requestInit().pipe(
		Effect.flatMap((init) => Effect.tryPromise(() => call(init))),
		Effect.filterOrFail(
			(res): res is Extract<R, { readonly status: 200 }> =>
				res.status === HTTP_OK,
			(res) => httpError(res.status),
		),
	);

const checkCreated = <R extends { readonly status: number }>(
	call: (init: RequestInit) => Promise<R>,
): Effect.Effect<Extract<R, { readonly status: 201 | 202 }>, Error> =>
	requestInit().pipe(
		Effect.flatMap((init) => Effect.tryPromise(() => call(init))),
		Effect.filterOrFail(
			(res): res is Extract<R, { readonly status: 201 | 202 }> =>
				res.status === HTTP_CREATED || res.status === HTTP_ACCEPTED,
			(res) => httpError(res.status),
		),
	);

export type { GeneratedAzureApi };
export { API_VERSION, checkCreated, checkOk, generatedApi, itemsParams };
