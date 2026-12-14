import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode } from "../../codecs/adapters/azure-address.ts";
import { HostError } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type { CreateThreadBody } from "../../generated/adapters/azure/azure.g.ts";
import { createAzureClient } from "./azure-client.ts";

type GeneratedAzureApi = NonNullable<Parameters<typeof createAzureClient>[0]>;

const VIOLATION_LINE = 23;
const VOTE_APPROVE = 10;
const CREATED_THREAD_ID = 99;
const HTTP_OK = 200;

const prUrl = TargetUrl.of(
	"https://dev.azure.com/org/proj/_git/repo/pullrequest/42",
);

const wirePull = {
	status: "active",
	mergeStatus: "succeeded",
	lastMergeSourceCommit: { commitId: "h2" },
	lastMergeTargetCommit: { commitId: "b1" },
};

const wireThreads = {
	value: [{ id: 7, isDeleted: false, comments: [{ content: "note" }] }],
};

const sampleInlineThread: CreateThreadBody = {
	comments: [{ parentCommentId: 0, commentType: 1, content: "ok" }],
	status: 1,
	threadContext: {
		filePath: "/src/a.cs",
		rightFileStart: { line: VIOLATION_LINE, offset: 1 },
		rightFileEnd: { line: VIOLATION_LINE, offset: 1 },
	},
};

const ok = <T>(data: T): Promise<{ status: 200; data: T; headers: Headers }> =>
	Promise.resolve({ status: HTTP_OK, data, headers: new Headers() });

const okApi: GeneratedAzureApi = {
	pullRequestsGet: (): ReturnType<GeneratedAzureApi["pullRequestsGet"]> =>
		ok(wirePull),
	pullRequestThreadsList: (): ReturnType<
		GeneratedAzureApi["pullRequestThreadsList"]
	> => ok(wireThreads),
	itemsGet: (): ReturnType<GeneratedAzureApi["itemsGet"]> => ok(new Blob([])),
	pullRequestThreadsCreate: (): ReturnType<
		GeneratedAzureApi["pullRequestThreadsCreate"]
	> => ok({ id: CREATED_THREAD_ID }),
	connectionDataGet: (): ReturnType<GeneratedAzureApi["connectionDataGet"]> =>
		ok({ authenticatedUser: { id: "user-42" } }),
	pullRequestReviewersVote: (): ReturnType<
		GeneratedAzureApi["pullRequestReviewersVote"]
	> => ok({ vote: VOTE_APPROVE }),
};

const failingApi: GeneratedAzureApi = {
	...okApi,
	pullRequestsGet: (): ReturnType<GeneratedAzureApi["pullRequestsGet"]> =>
		Promise.reject(new Error("400")),
};

it("createAzureClient decodes generated responses and fails with HostError on HTTP errors", async () => {
	const target = Effect.runSync(encode(prUrl, undefined));
	const okClient = createAzureClient(okApi);
	const failClient = createAzureClient(failingApi);

	const pr = await Effect.runPromise(okClient.getPull(target));
	const threads = await Effect.runPromise(okClient.listThreads(target));
	const created = await Effect.runPromise(
		okClient.createThread(target, sampleInlineThread),
	);
	const connection = await Effect.runPromise(
		okClient.getConnectionData(target),
	);
	await Effect.runPromise(
		okClient.castVote(target, connection.authenticatedUser.id, {
			vote: VOTE_APPROVE,
		}),
	);
	const bad = await Effect.runPromise(Effect.flip(failClient.getPull(target)));

	assert.deepEqual(
		[
			pr.headSha,
			threads[0]?.firstComment,
			created.id,
			connection.authenticatedUser.id,
			bad,
		],
		["h2", "note", CREATED_THREAD_ID, "user-42", HostError],
	);
});
