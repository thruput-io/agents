import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, unzipSync, zipSync } from "fflate";
import type {
	AzurePullSnapshot,
	AzureThreadEntry,
} from "../../codecs/adapters/azure-address.ts";
import { AlreadyReviewed, HostError, Refused } from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type {
	ConnectionData,
	CreatedThread,
} from "../../generated/adapters/azure/client.g.ts";
import { type AzureClient, createAzureClient } from "./azure-client.ts";
import { AzureHost } from "./azure-host.ts";
import { checkStatus } from "./azure-http.ts";

type GeneratedAzureApi = NonNullable<Parameters<typeof createAzureClient>[0]>;

const HTTP_OK = 200;
const HTTP_NON_AUTHORITATIVE = 203;
const prUrl = TargetUrl.of(
	"https://dev.azure.com/org/proj/_git/repo/pullrequest/42",
);

const samplePr: AzurePullSnapshot = {
	status: "active",
	mergeStatus: "succeeded",
	baseSha: "base111",
	headSha: "head222",
};

const clientWith = (overrides: Partial<AzureClient> = {}): AzureClient => ({
	getPull: (): Effect.Effect<AzurePullSnapshot, HostError> =>
		Effect.succeed(samplePr),
	listThreads: (): Effect.Effect<readonly AzureThreadEntry[], HostError> =>
		Effect.succeed([]),
	downloadZipball: (): Effect.Effect<Uint8Array, HostError> =>
		Effect.succeed(zipSync({ "src/a.cs": strToU8("class A {}") })),
	createThread: (): Effect.Effect<CreatedThread, HostError> =>
		Effect.succeed({ id: 1 }),
	getConnectionData: (): Effect.Effect<ConnectionData, HostError> =>
		Effect.succeed({ authenticatedUser: { id: "rev-1" } }),
	castVote: (): Effect.Effect<void, HostError> => Effect.void,
	...overrides,
});

const failureOf = (overrides: Partial<AzureClient>): Promise<NotReviewable> =>
	Effect.runPromise(
		Effect.flip(AzureHost.create(clientWith(overrides)).getChange(prUrl)),
	);

it("getChange fetches base and head zipballs for an active Azure PR", async () => {
	const host = AzureHost.create(clientWith());

	const packaged = await Effect.runPromise(host.getChange(prUrl));
	const [returnedUrl, base, head] = await Effect.runPromise(
		packaged.readArchives(),
	);

	assert.deepEqual(
		[
			returnedUrl,
			base.readBytes((b) => Object.keys(unzipSync(b))),
			head.readBytes((b) => Object.keys(unzipSync(b))),
		],
		[prUrl, ["src/a.cs"], ["src/a.cs"]],
	);
});

it("getChange rejects already-reviewed, conflicted, completed, and failing PRs", async () => {
	const reviewedThread: AzureThreadEntry = {
		deleted: false,
		firstComment: "**Verdict: approve**\n\nChecked at head222",
	};

	const results = await Promise.all([
		failureOf({ listThreads: () => Effect.succeed([reviewedThread]) }),
		failureOf({
			getPull: () => Effect.succeed({ ...samplePr, status: "completed" }),
		}),
		failureOf({
			getPull: () => Effect.succeed({ ...samplePr, mergeStatus: "conflicts" }),
		}),
		failureOf({ getPull: () => Effect.fail(HostError) }),
	]);

	assert.deepEqual(results, [AlreadyReviewed, Refused, Refused, HostError]);
});

const unused = (): Promise<never> => Promise.reject(new Error("unused"));

const unusedApi: GeneratedAzureApi = {
	pullRequestsGet: unused,
	pullRequestThreadsList: unused,
	itemsGet: unused,
	pullRequestThreadsCreate: unused,
	connectionDataGet: unused,
	pullRequestReviewersVote: unused,
};

it("createAzureClient downloads zipball via generated itemsGet endpoint", async () => {
	const rawZip = zipSync({ "src/a.cs": strToU8("class A {}") });
	const seen: string[] = [];
	const okClient = createAzureClient({
		...unusedApi,
		itemsGet: (
			...args: Parameters<GeneratedAzureApi["itemsGet"]>
		): ReturnType<GeneratedAzureApi["itemsGet"]> => {
			seen.push(args[3].$format);
			return Promise.resolve({
				status: HTTP_OK,
				data: new Blob([Buffer.from(rawZip)]),
				headers: new Headers(),
			});
		},
	});

	const packaged = await Effect.runPromise(
		AzureHost.create({
			...clientWith(),
			downloadZipball: okClient.downloadZipball,
		}).getChange(prUrl),
	);
	const [, base] = await Effect.runPromise(packaged.readArchives());

	assert.deepEqual(
		[seen[0], base.readBytes((b) => Object.keys(unzipSync(b)))],
		["zip", ["src/a.cs"]],
	);
});

it("checkStatus rejects HTTP 203 sign-in pages as HostError", async () => {
	const signInFail = await Effect.runPromise(
		Effect.flip(
			checkStatus(() => Promise.resolve({ status: HTTP_NON_AUTHORITATIVE })),
		),
	);

	assert.equal(signInFail, HostError);
});
