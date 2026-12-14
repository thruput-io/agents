import { Buffer } from "node:buffer";
import { env } from "node:process";
import { Effect } from "effect";
import { hostFailure } from "../../codecs/adapters/azure-address.ts";
import type { HostError } from "../../domain/index.ts";
import {
	connectionDataGet,
	itemsGet,
	pullRequestReviewersVote,
	pullRequestsGet,
	pullRequestThreadsCreate,
	pullRequestThreadsList,
} from "../../generated/adapters/azure/client.g.ts";

interface GeneratedAzureApi {
	readonly pullRequestsGet: typeof pullRequestsGet;
	readonly pullRequestThreadsList: typeof pullRequestThreadsList;
	readonly itemsGet: typeof itemsGet;
	readonly pullRequestThreadsCreate: typeof pullRequestThreadsCreate;
	readonly connectionDataGet: typeof connectionDataGet;
	readonly pullRequestReviewersVote: typeof pullRequestReviewersVote;
}

const ADO_PAT_KEY = "AZURE_DEVOPS_EXT_PAT";
const HTTP_OK_MIN = 200;
const HTTP_OK_MAX = 300;
const HTTP_NON_AUTHORITATIVE = 203;
const API_VERSION = { "api-version": "7.1" } as const;
const CONNECTION_VERSION = { "api-version": "7.1-preview.1" } as const;

const generatedApi: GeneratedAzureApi = {
	pullRequestsGet,
	pullRequestThreadsList,
	itemsGet,
	pullRequestThreadsCreate,
	connectionDataGet,
	pullRequestReviewersVote,
};

const itemsParams = (sha: string): Parameters<typeof itemsGet>[3] => ({
	...API_VERSION,
	scopePath: "/",
	recursionLevel: "full",
	$format: "zip",
	"versionDescriptor.version": sha,
	"versionDescriptor.versionType": "commit",
	zipForUnix: true,
});

const requestInit = (): RequestInit => {
	const base: Record<string, string> = {
		accept: "application/json",
		"user-agent": "thruput-review-tool",
	};
	const pat = env[ADO_PAT_KEY];

	if (pat !== undefined && pat.length > 0) {
		const encoded = Buffer.from(`:${pat}`).toString("base64");
		return { headers: { ...base, authorization: `Basic ${encoded}` } };
	}

	return { headers: base };
};

const isAuthorizedOk = (status: number): boolean =>
	status >= HTTP_OK_MIN &&
	status < HTTP_OK_MAX &&
	status !== HTTP_NON_AUTHORITATIVE;

const checkStatus = <R extends { readonly status: number }>(
	call: () => Promise<R>,
): Effect.Effect<R, HostError> =>
	Effect.tryPromise({ try: call, catch: hostFailure }).pipe(
		Effect.filterOrFail((res) => isAuthorizedOk(res.status), hostFailure),
	);

const decodeWith = <T>(fn: () => T): Effect.Effect<T, HostError> =>
	Effect.try({ try: fn, catch: hostFailure });

export type { GeneratedAzureApi };
export {
	API_VERSION,
	CONNECTION_VERSION,
	checkStatus,
	decodeWith,
	generatedApi,
	itemsParams,
	requestInit,
};
