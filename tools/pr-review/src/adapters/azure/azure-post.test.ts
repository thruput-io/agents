import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import type { AzureTarget } from "../../codecs/adapters/azure-address.ts";
import type {
	AzurePullSnapshot,
	AzureThreadEntry,
} from "../../codecs/adapters/azure-change.ts";
import { HostError } from "../../domain/errors.ts";
import type { Verdict } from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type {
	CreatedThreadOutput,
	CreateThreadBody,
	InlineThreadBody,
	VoteBody,
} from "../../generated/adapters/azure/azure.g.ts";
import type { AzureClient } from "./azure-client.ts";
import { AzureHost } from "./azure-host.ts";

const VIOLATION_LINE = 23;
const VOTE_APPROVE = 10;
const VOTE_REJECT = -10;

const prUrl = TargetUrl.of(
	"https://dev.azure.com/org/proj/_git/repo/pullrequest/42",
);

const samplePr: AzurePullSnapshot = {
	status: "active",
	mergeStatus: "succeeded",
	baseSha: "base111",
	headSha: "head222",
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
	getPull: (): Effect.Effect<AzurePullSnapshot, HostError> =>
		Effect.succeed(samplePr),
	listThreads: (): Effect.Effect<readonly AzureThreadEntry[], HostError> =>
		Effect.succeed([]),
	downloadZipball: (): Effect.Effect<Uint8Array, HostError> =>
		Effect.succeed(zipSync({ "a.ts": strToU8("x") })),
	createThread: (
		_target: AzureTarget,
		body: CreateThreadBody,
	): Effect.Effect<CreatedThreadOutput, HostError> =>
		Effect.sync(() => {
			threads.push(body);
			return { id: threads.length };
		}),
	getReviewerId: (): Effect.Effect<string, HostError> =>
		Effect.succeed("rev-1"),
	castVote: (
		_target: AzureTarget,
		_reviewerId: string,
		vote: VoteBody,
	): Effect.Effect<void, HostError> =>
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
		castVote: (): Effect.Effect<void, HostError> => Effect.fail(HostError),
	});

	const error = await Effect.runPromise(
		Effect.flip(failing.postReport(prUrl, cleanVerdicts)),
	);

	assert.equal(error, HostError);
});
