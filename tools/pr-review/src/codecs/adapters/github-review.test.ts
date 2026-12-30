import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import { Review } from "../../domain/review.ts";
import { RuleId } from "../../domain/rule-id.ts";
import { ValidFileAnchor, ValidLineAnchor } from "../../domain/surface.ts";
import { Clean, Description, Violation } from "../../domain/verdict.ts";
import { PullsCreateReviewBodyEvent } from "../../generated/adapters/github/client.g.ts";
import { HEAD_SHA, samplePullRequest } from "./github-pull.test-support.ts";
import { decode, encode } from "./github-review.ts";

const COMMIT_ID_KEY = "commit_id";
const AGENTS_URL = "https://thruput.se/agents/";

const violatingReview = Review.of([
	Violation.of(
		RuleId.of("No silent catch"),
		ValidLineAnchor.of({ file: "src/a.ts", line: 3 }),
		Description.of("Swallowed"),
	),
	Violation.of(
		RuleId.of("Delete unused"),
		ValidFileAnchor.of({ file: "src/b.ts" }),
		Description.of("Unused"),
	),
]);

it("encodes clean verdicts as APPROVE with summary and zero comments", () => {
	const review = Review.of([Clean.of(RuleId.of("Stated purpose"))]);
	const body = Effect.runSync(encode(samplePullRequest, review));
	const expectedSummary = `**Verdict: approve**

1 rules checked at abc1234 against [the rules](${AGENTS_URL}): 0 violations.`;

	assert.deepEqual(body, {
		[COMMIT_ID_KEY]: HEAD_SHA,
		event: PullsCreateReviewBodyEvent.APPROVE,
		body: expectedSummary,
		comments: [],
	});
});

it("encodes line and file violations as REQUEST_CHANGES", () => {
	const body = Effect.runSync(encode(samplePullRequest, violatingReview));
	const expectedSummary = `**Verdict: request-changes**

2 rules checked at abc1234 against [the rules](${AGENTS_URL}): 2 violations.

- \`src/b.ts\`: **[Delete unused](${AGENTS_URL}#delete-unused)**

Unused`;
	const expectedComment = `**[No silent catch](${AGENTS_URL}#no-silent-catch)**

Swallowed`;

	assert.deepEqual(body, {
		[COMMIT_ID_KEY]: HEAD_SHA,
		event: PullsCreateReviewBodyEvent.REQUEST_CHANGES,
		body: expectedSummary,
		comments: [
			{
				path: "src/a.ts",
				line: 3,
				side: "RIGHT",
				body: expectedComment,
			},
		],
	});
});

it("decode adopts Error and UnknownFormat into HostError", () => {
	const cleanReview = Review.of([]);
	const fromError = Effect.runSync(
		Effect.flip(decode(Effect.fail(new Error("boom")))),
	);
	const fromUnknown = Effect.runSync(
		Effect.flip(decode(Effect.fail(UnknownFormat))),
	);
	const ok = Effect.runSync(decode(Effect.succeed(cleanReview)));

	assert.deepEqual(
		[fromError, fromUnknown, ok],
		[HostError.fromCause(new Error("boom")), HostError, cleanReview],
	);
});
