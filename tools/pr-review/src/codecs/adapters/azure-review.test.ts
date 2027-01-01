import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import { Review as DomainReview } from "../../domain/review.ts";
import { RuleId } from "../../domain/rule-id.ts";
import { ValidFileAnchor, ValidLineAnchor } from "../../domain/surface.ts";
import {
	Clean,
	Description,
	NotApplicable,
	Violation,
} from "../../domain/verdict.ts";
import {
	CommentCommentType,
	CommentThreadStatus,
	type GitPullRequest,
	type GitPullRequestCommentThread,
	type PullRequestsGetPullRequestPathParameters,
} from "../../generated/adapters/azure/client.g.ts";
import { decode, encode } from "./azure-review.ts";

const HEAD_SHA = "head-sha-123";
const RULE_BASE_URL = "https://thruput.se/agents/";
const PULL_PARAMS: PullRequestsGetPullRequestPathParameters = {
	organization: "org",
	project: "proj",
	repositoryId: "repo",
	pullRequestId: 7,
};
const SAMPLE_PULL: GitPullRequest = {
	pullRequestId: 7,
	lastMergeSourceCommit: { commitId: HEAD_SHA },
};

const sampleViolations = DomainReview.of([
	Violation.of(
		RuleId.of("No default on failure"),
		ValidLineAnchor.of({ file: "src/service.ts", line: 12 }),
		Description.of("Fallback returned"),
	),
	Violation.of(
		RuleId.of("Single-purpose components"),
		ValidFileAnchor.of({ file: "/src/handler.ts" }),
		Description.of("Oversized module"),
	),
]);

const EXPECTED_LINE_THREAD: GitPullRequestCommentThread = {
	status: CommentThreadStatus.active,
	comments: [
		{
			parentCommentId: 0,
			commentType: CommentCommentType.text,
			content: `**[No default on failure](${RULE_BASE_URL}#no-default-on-failure)**\n\nFallback returned`,
		},
	],
	threadContext: {
		filePath: "/src/service.ts",
		rightFileStart: { line: 12, offset: 1 },
		rightFileEnd: { line: 12, offset: 1 },
	},
};

const EXPECTED_FILE_THREAD: GitPullRequestCommentThread = {
	status: CommentThreadStatus.active,
	comments: [
		{
			parentCommentId: 0,
			commentType: CommentCommentType.text,
			content: `**[Single-purpose components](${RULE_BASE_URL}#single-purpose-components)**\n\nOversized module`,
		},
	],
	threadContext: {
		filePath: "/src/handler.ts",
	},
};

const frozenState = (
	thread: GitPullRequestCommentThread,
): readonly (boolean | readonly boolean[] | undefined)[] => [
	Object.isFrozen(thread),
	Object.isFrozen(thread.comments),
	Object.isFrozen(thread.threadContext),
	Object.isFrozen(thread.threadContext?.rightFileStart),
	Object.isFrozen(thread.threadContext?.rightFileEnd),
	thread.comments?.map((entry) => Object.isFrozen(entry)),
];

const EXPECTED_LEDGER = [
	`Review Ledger (${HEAD_SHA})`,
	"rule\tverdict\tanchor\tdescription",
	"Stated purpose\tclean",
	"No mutators\tnotApplicable",
].join("\n");

it("encodes a clean review as an approve submission with exact ledger text and no threads", async () => {
	const review = DomainReview.of([
		Clean.of(RuleId.of("Stated purpose")),
		NotApplicable.of(RuleId.of("No mutators")),
	]);
	const submission = Effect.runSync(encode(SAMPLE_PULL, review));
	const bodyText = await submission.attachmentBody().text();

	assert.deepEqual(
		[
			Object.isFrozen(submission),
			Array.from(submission),
			submission.vote(),
			submission.attachmentTarget(PULL_PARAMS),
			bodyText,
		],
		[
			true,
			[],
			{ vote: 10 },
			{ ...PULL_PARAMS, fileName: `review-ledger-${HEAD_SHA}.txt` },
			EXPECTED_LEDGER,
		],
	);
});

it("encodes line and file violations into deeply frozen comment threads and a reject vote", () => {
	const submission = Effect.runSync(encode(SAMPLE_PULL, sampleViolations));
	const threads = Array.from(submission);

	assert.deepEqual(
		[threads, submission.vote(), threads.map(frozenState)],
		[
			[EXPECTED_LINE_THREAD, EXPECTED_FILE_THREAD],
			{ vote: -10 },
			[
				[true, true, true, true, true, [true]],
				[true, true, true, true, true, [true]],
			],
		],
	);
});

it("resolves reviewer path parameters from attachment author and rejects missing SHAs or authors", () => {
	const submission = Effect.runSync(encode(SAMPLE_PULL, sampleViolations));
	const reviewer = Effect.runSync(
		submission.reviewerTarget(PULL_PARAMS, {
			id: 9,
			displayName: "ledger.md",
			author: { id: "bot-1" },
		}),
	);
	const missingAuthor = Effect.runSync(
		Effect.flip(submission.reviewerTarget(PULL_PARAMS, { id: 9 })),
	);
	const missingSha = Effect.runSync(
		Effect.flip(encode({ pullRequestId: 7 }, sampleViolations)),
	);

	assert.deepEqual(
		[reviewer, missingAuthor, missingSha],
		[
			{ ...PULL_PARAMS, reviewerId: "bot-1" },
			HostError.fromCause(new Error("attachment response missing author")),
			HostError.fromCause(new Error("pull request missing head SHA")),
		],
	);
});

it("decode converts Error and UnknownFormat failures into HostError while preserving Review", async () => {
	const existingHostError = HostError.fromCause(new Error("network"));
	const adoptedError = await Effect.runPromise(
		Effect.flip(decode(Effect.fail(new Error("azure failure")))),
	);
	const adoptedFormat = await Effect.runPromise(
		Effect.flip(decode(Effect.fail(UnknownFormat))),
	);
	const preservedHostError = await Effect.runPromise(
		Effect.flip(decode(Effect.fail(existingHostError))),
	);
	const succeeded = await Effect.runPromise(
		decode(Effect.succeed(sampleViolations)),
	);

	assert.deepEqual(
		[adoptedError, adoptedFormat, preservedHostError, succeeded],
		[
			HostError.fromCause(new Error("azure failure")),
			HostError,
			existingHostError,
			sampleViolations,
		],
	);
});
