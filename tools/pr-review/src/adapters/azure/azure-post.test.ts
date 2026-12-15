import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { HostError } from "../../domain/errors.ts";
import type { Verdict } from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type {
	AzurePullRequest,
	AzureThreadsList,
	ConnectionData,
	CreatedThread,
	CreateThreadBody,
	InlineThreadBody,
	VoteBody,
} from "../../generated/adapters/azure/client.g.ts";
import type { AzureClient } from "./azure-client.ts";
import { AzureHost } from "./azure-host.ts";

const VIOLATION_LINE = 23;
const VOTE_APPROVE = 10;
const VOTE_REJECT = -10;

const prUrl = TargetUrl.of(
	"https://dev.azure.com/org/proj/_git/repo/pullrequest/42",
);

const samplePr: AzurePullRequest = {
	status: "active",
	mergeStatus: "succeeded",
	lastMergeTargetCommit: { commitId: "base111" },
	lastMergeSourceCommit: { commitId: "head222" },
};

const cleanVerdicts: readonly Verdict[] = [{ ruleId: "R1", type: "clean" }];

const lineViolations: readonly Verdict[] = [
	{
		ruleId: "R1",
		type: "violation",
		description: "Swallows error",
		anchor: { file: "src/a.cs", line: VIOLATION_LINE },
	},
];

const fileViolations: readonly Verdict[] = [
	{
		ruleId: "R2",
		type: "violation",
		description: "Missing header",
		anchor: { file: "src/b.cs" },
	},
];

const isInlineThread = (body: CreateThreadBody): body is InlineThreadBody =>
	"threadContext" in body;

const recordingClient = (
	threads: CreateThreadBody[],
	votes: VoteBody[],
): AzureClient => ({
	getPull: (): Effect.Effect<AzurePullRequest, Error> =>
		Effect.succeed(samplePr),
	listThreads: (): Effect.Effect<AzureThreadsList, Error> =>
		Effect.succeed({ value: [] }),
	downloadZipball: (): Effect.Effect<Uint8Array, Error> =>
		Effect.succeed(zipSync({ "a.ts": strToU8("x") })),
	createThread: (
		_coords: readonly [string, string, string, number],
		body: CreateThreadBody,
	): Effect.Effect<CreatedThread, Error> =>
		Effect.sync(() => {
			threads.push(body);
			return { id: threads.length };
		}),
	getConnectionData: (): Effect.Effect<ConnectionData, Error> =>
		Effect.succeed({ authenticatedUser: { id: "rev-1" } }),
	castVote: (
		_coords: readonly [string, string, string, number],
		_reviewerId: string,
		vote: VoteBody,
	): Effect.Effect<void, Error> =>
		Effect.sync(() => {
			votes.push(vote);
		}),
});

it("postReport posts inline threads, file-level findings, summary, and votes", async () => {
	const threads: CreateThreadBody[] = [];
	const votes: VoteBody[] = [];
	const host = AzureHost.create(recordingClient(threads, votes));

	await Effect.runPromise(host.postReport(prUrl, cleanVerdicts));
	await Effect.runPromise(host.postReport(prUrl, lineViolations));
	await Effect.runPromise(host.postReport(prUrl, fileViolations));

	const inlinePaths = threads
		.filter(isInlineThread)
		.map((t) => t.threadContext.filePath);
	const fileSummary = String(threads.at(-1)?.comments[0]?.content);

	assert.deepEqual(
		[votes.map((v) => v.vote), inlinePaths, fileSummary.includes("`src/b.cs`")],
		[[VOTE_APPROVE, VOTE_REJECT, VOTE_REJECT], ["/src/a.cs"], true],
	);
});

it("postReport propagates HostError from the client", async () => {
	const failing = AzureHost.create({
		...recordingClient([], []),
		castVote: (): Effect.Effect<void, Error> =>
			Effect.fail(new Error("vote failed")),
	});

	const error = await Effect.runPromise(
		Effect.flip(failing.postReport(prUrl, cleanVerdicts)),
	);

	assert.deepEqual(error, HostError.withDetails("vote failed"));
});
