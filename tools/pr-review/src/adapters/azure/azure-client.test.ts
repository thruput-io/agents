import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode } from "../../codecs/adapters/azure-address.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import {
	CommentCommentType,
	CommentThreadStatus,
	type GitPullRequest,
	type GitPullRequestCommentThread,
} from "../../generated/adapters/azure/client.g.ts";
import { createAzureClient } from "./azure-client.ts";

type GeneratedAzureApi = NonNullable<Parameters<typeof createAzureClient>[0]>;

const VIOLATION_LINE = 23;
const VOTE_APPROVE = 10;
const CREATED_THREAD_ID = 99;
const HTTP_OK = 200;
const HTTP_CREATED = 201;

const prUrl = TargetUrl.of(
	"https://dev.azure.com/org/proj/_git/repo/pullrequest/42",
);

const wirePull: GitPullRequest = {
	status: "active",
	mergeStatus: "succeeded",
	lastMergeSourceCommit: { commitId: "h2" },
	lastMergeTargetCommit: { commitId: "b1" },
};

const wireThreads = {
	value: [{ id: 7, isDeleted: false, comments: [{ content: "note" }] }],
};

const sampleInlineThread: GitPullRequestCommentThread = {
	comments: [
		{ parentCommentId: 0, commentType: CommentCommentType.text, content: "ok" },
	],
	status: CommentThreadStatus.active,
	threadContext: {
		filePath: "/src/a.cs",
		rightFileStart: { line: VIOLATION_LINE, offset: 1 },
		rightFileEnd: { line: VIOLATION_LINE, offset: 1 },
	},
};

const ok = <T>(data: T): Promise<{ status: 200; data: T; headers: Headers }> =>
	Promise.resolve({ status: HTTP_OK, data, headers: new Headers() });

const okApi: GeneratedAzureApi = {
	pullRequestsGetPullRequest: (): ReturnType<
		GeneratedAzureApi["pullRequestsGetPullRequest"]
	> => ok(wirePull),
	pullRequestThreadsList: (): ReturnType<
		GeneratedAzureApi["pullRequestThreadsList"]
	> => ok(wireThreads),
	itemsList: (): ReturnType<GeneratedAzureApi["itemsList"]> => ok(new Blob([])),
	pullRequestThreadsCreate: (): ReturnType<
		GeneratedAzureApi["pullRequestThreadsCreate"]
	> => ok({ id: CREATED_THREAD_ID }),
	pullRequestAttachmentsCreate: (): ReturnType<
		GeneratedAzureApi["pullRequestAttachmentsCreate"]
	> =>
		Promise.resolve({
			status: HTTP_CREATED,
			data: {
				author: { id: "user-42" },
				displayName: "review-ledger-h2.txt",
				url: "https://dev.azure.com/org/proj/_apis/git/attachments/review-ledger-h2.txt",
			},
			headers: new Headers(),
		}),
	pullRequestReviewersCreatePullRequestReviewer: (): ReturnType<
		GeneratedAzureApi["pullRequestReviewersCreatePullRequestReviewer"]
	> => ok({ vote: VOTE_APPROVE }),
};

const failingApi: GeneratedAzureApi = {
	...okApi,
	pullRequestsGetPullRequest: (): ReturnType<
		GeneratedAzureApi["pullRequestsGetPullRequest"]
	> => Promise.reject(new Error("400")),
};

it("createAzureClient decodes generated responses and fails on HTTP errors", async () => {
	const target = Effect.runSync(encode(prUrl));
	const okClient = createAzureClient(okApi);
	const failClient = createAzureClient(failingApi);
	const [pr, threads, created, attachment] = await Promise.all([
		Effect.runPromise(okClient.getPull(target)),
		Effect.runPromise(okClient.listThreads(target)),
		Effect.runPromise(okClient.createThread(target, sampleInlineThread)),
		Effect.runPromise(
			okClient.createAttachment(target, ["review-ledger-h2.txt", "ledger"]),
		),
	]);
	await Effect.runPromise(
		okClient.castVote(target, "user-42", { vote: VOTE_APPROVE }),
	);
	const bad = await Effect.runPromise(Effect.flip(failClient.getPull(target)));

	assert.deepEqual(
		[
			pr.lastMergeSourceCommit?.commitId,
			threads.value[0]?.comments?.[0]?.content,
			created.id,
			attachment.displayName,
			bad instanceof Error,
		],
		["h2", "note", CREATED_THREAD_ID, "review-ledger-h2.txt", true],
	);
});
