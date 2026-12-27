import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import { Review } from "../../domain/review.ts";
import { RuleId } from "../../domain/rule-id.ts";
import { ValidLineAnchor } from "../../domain/surface.ts";
import { Description, Violation } from "../../domain/verdict.ts";
import {
	decode as decodeAzureReview,
	encode as encodeAzureReview,
} from "./azure-review.ts";
import { decode as decodeGitHubReview } from "./github-review.ts";

const sampleReview = Review.of([
	Violation.of(
		RuleId.of("No silent catch"),
		ValidLineAnchor.of({ file: "src/a.ts", line: 3 }),
		Description.of("Swallowed"),
	),
]);

it("azure-review encodes PR review threads, attachment finalizer, and vote", async () => {
	const [threads, ledger, finalize, vote] = await Effect.runPromise(
		encodeAzureReview(
			{
				lastMergeSourceCommit: { commitId: "head-sha" },
				repository: { project: { name: "proj" }, name: "repo" },
				pullRequestId: 7,
			},
			sampleReview,
		),
	);
	const reviewerId = await Effect.runPromise(
		finalize({
			id: 9,
			displayName: "ledger.md",
			url: "https://dev.azure.com/att/9",
			author: { id: "bot-1" },
		}),
	);
	const err = await Effect.runPromise(
		Effect.flip(encodeAzureReview({ pullRequestId: 7 }, sampleReview)),
	);

	assert.equal(ledger[0].includes("head-sha"), true);
	assert.equal(threads.length, 1);
	assert.equal(vote.vote, -10);
	assert.equal(reviewerId, "bot-1");
	assert.equal(err.match({ hostError: () => true }), true);
});

it("decode maps UnknownFormat and Error to HostError", async () => {
	const adoptedAz = await Effect.runPromise(
		Effect.flip(decodeAzureReview(Effect.fail(UnknownFormat))),
	);
	const adoptedGh = await Effect.runPromise(
		Effect.flip(decodeGitHubReview(Effect.fail(new Error("boom")))),
	);

	assert.equal(adoptedAz, HostError);
	assert.equal(adoptedGh.match({ hostError: () => true }), true);
});
