import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode } from "../../codecs/adapters/azure-address.ts";
import { HostError } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type { CreateThreadBody } from "../../generated/adapters/azure/azure.g.ts";
import { type AzureClient, createAzureClient } from "./azure-client.ts";

const VIOLATION_LINE = 23;
const VOTE_APPROVE = 10;
const CREATED_THREAD_ID = 99;
const HTTP_BAD_REQUEST = 400;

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

const queuedClient = (responses: readonly Response[]): AzureClient => {
	let index = 0;

	return createAzureClient(() => {
		const next = responses[index];
		index += 1;
		return Promise.resolve(
			next ?? new Response("", { status: HTTP_BAD_REQUEST }),
		);
	});
};

it("createAzureClient decodes responses and fails with HostError on HTTP errors", async () => {
	const target = Effect.runSync(encode(prUrl, undefined));
	const client = queuedClient([
		Response.json(wirePull),
		Response.json(wireThreads),
		Response.json({ id: CREATED_THREAD_ID }),
		Response.json({ authenticatedUser: { id: "user-42" } }),
		Response.json({ vote: VOTE_APPROVE }),
		new Response("bad", { status: HTTP_BAD_REQUEST }),
	]);

	const pr = await Effect.runPromise(client.getPull(target));
	const threads = await Effect.runPromise(client.listThreads(target));
	const created = await Effect.runPromise(
		client.createThread(target, sampleInlineThread),
	);
	const reviewerId = await Effect.runPromise(client.getReviewerId(target));
	await Effect.runPromise(
		client.castVote(target, reviewerId, { vote: VOTE_APPROVE }),
	);
	const bad = await Effect.runPromise(Effect.flip(client.getPull(target)));

	assert.deepEqual(
		[pr.headSha, threads[0]?.firstComment, created.id, reviewerId, bad],
		["h2", "note", CREATED_THREAD_ID, "user-42", HostError],
	);
});
