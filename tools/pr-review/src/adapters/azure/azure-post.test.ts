import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { HostError } from "../../domain/errors.ts";
import type { Verdict } from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type {
	Attachment,
	GitPullRequest,
	GitPullRequestCommentThread,
	IdentityRefWithVote,
	PullRequestThreadsList200,
} from "../../generated/adapters/azure/client.g.ts";
import type { AzureClient } from "./azure-client.ts";
import { AzureHost } from "./azure-host.ts";

type AzureCoords = readonly [string, string, string, number];

const VIOLATION_LINE = 23;
const VOTE_APPROVE = 10;
const VOTE_REJECT = -10;
const LEDGER_NAME = "review-ledger-head222.txt";

const prUrl = TargetUrl.of(
	"https://dev.azure.com/org/proj/_git/repo/pullrequest/42",
);

const samplePr: GitPullRequest = {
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

interface RecordedAzure {
	readonly threads: GitPullRequestCommentThread[];
	readonly votes: IdentityRefWithVote[];
	readonly attachments: (readonly [string, string])[];
}

const recordingClient = (recorded: RecordedAzure): AzureClient => ({
	getPull: (): Effect.Effect<GitPullRequest, Error> => Effect.succeed(samplePr),
	listThreads: (): Effect.Effect<PullRequestThreadsList200, Error> =>
		Effect.succeed({ value: [] }),
	downloadZipball: (): Effect.Effect<Uint8Array, Error> =>
		Effect.succeed(zipSync({ "a.ts": strToU8("x") })),
	createThread: (
		_coords: AzureCoords,
		body: GitPullRequestCommentThread,
	): Effect.Effect<GitPullRequestCommentThread, Error> =>
		Effect.sync(() => {
			recorded.threads.push(body);
			return { id: recorded.threads.length };
		}),
	createAttachment: (
		_coords: AzureCoords,
		attachment: readonly [string, string],
	): Effect.Effect<Attachment, Error> =>
		Effect.sync(() => {
			recorded.attachments.push(attachment);
			return {
				author: { id: "rev-1" },
				displayName: attachment[0],
				url: `https://dev.azure.com/org/proj/_apis/git/attachments/${attachment[0]}`,
			};
		}),
	castVote: (
		_coords: AzureCoords,
		_reviewerId: string,
		vote: IdentityRefWithVote,
	): Effect.Effect<void, Error> =>
		Effect.sync(() => {
			recorded.votes.push(vote);
		}),
});

it("postReport uploads ledger .txt attachment, posts inline threads, summary, and votes", async () => {
	const recorded: RecordedAzure = { threads: [], votes: [], attachments: [] };
	const host = AzureHost.create(recordingClient(recorded));
	await Effect.runPromise(host.postReport(prUrl, cleanVerdicts));
	await Effect.runPromise(host.postReport(prUrl, lineViolations));
	await Effect.runPromise(host.postReport(prUrl, fileViolations));

	const inlinePaths = recorded.threads
		.map((t) => t.threadContext?.filePath)
		.filter((p) => typeof p === "string");
	const summary = String(recorded.threads.at(-1)?.comments?.[0]?.content);

	assert.deepEqual(
		[
			recorded.votes.map((v) => v.vote),
			inlinePaths,
			recorded.attachments.map(([name]) => name),
			recorded.attachments[1]?.[1].includes("src/a.cs:23"),
			summary.includes("`src/b.cs`") && summary.includes(`[${LEDGER_NAME}](`),
		],
		[
			[VOTE_APPROVE, VOTE_REJECT, VOTE_REJECT],
			["/src/a.cs"],
			[LEDGER_NAME, LEDGER_NAME, LEDGER_NAME],
			true,
			true,
		],
	);
});

it("postReport propagates HostError from the client", async () => {
	const recorded: RecordedAzure = { threads: [], votes: [], attachments: [] };
	const failing = AzureHost.create({
		...recordingClient(recorded),
		castVote: (): Effect.Effect<void, Error> =>
			Effect.fail(new Error("vote failed")),
	});

	const error = await Effect.runPromise(
		Effect.flip(failing.postReport(prUrl, cleanVerdicts)),
	);

	assert.deepEqual(error, HostError.withDetails("vote failed"));
});
