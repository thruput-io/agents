import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Change } from "../domain/change.ts";
import { NoReview } from "../domain/no-review.ts";
import type { Review } from "../domain/review.ts";
import type { Rule } from "../domain/rule.ts";
import { ruleSample, urlSample } from "../domain/sample.test-support.ts";
import { Verdict } from "../domain/verdict.ts";
import { WorkdirFailed } from "../domain/workdir-failed.ts";
import type { StoredReview } from "../generated/perimeters/stored-review.g.ts";
import {
	nothingStored,
	notWritable,
	placeHeldBy,
	ReviewText,
	storedRecording,
} from "./disk.ts";
import { probeIn } from "./probe-session.ts";
import {
	everyRule,
	everyRuleAfterTheFirst,
	rulebookSample,
} from "./rulebook.test-support.ts";
import { rulesOver } from "./rulebook.ts";
import { sessionAt } from "./session.test-support.ts";
import { placeOf } from "./session.ts";
import { historyFrom, storedStart } from "./stored-review.ts";
import { RuleCodec } from "./values.ts";

const probe = probeIn(sessionAt("/work"), "purpose");
const review: Review = Change.of(urlSample(), []).review(
	rulesOver(rulebookSample).probesIn(sessionAt("/work")),
);
const started: StoredReview = { start: storedStart(review), recordings: [] };
const judged: StoredReview = {
	start: storedStart(review),
	recordings: [
		storedRecording(probe, Verdict.on(ruleSample("Stated purpose"))),
	],
};

const remainingIn = (stored: StoredReview): readonly Rule[] =>
	historyFrom(stored)
		.reviewOf(rulesOver(rulebookSample).probesIn(sessionAt("/work")))
		.status().remaining;

const rulesNamed = (names: readonly RuleText[]): readonly Rule[] =>
	names.map((name: RuleText): Rule => RuleCodec.decode(name));

type RuleText = ReturnType<typeof RuleCodec.encode>;

it("a probe leads to the place of its review", () => {
	assert.deepEqual(placeHeldBy(probe), placeOf(sessionAt("/work")));
});

it("a review is written as one line for its start and one for each recording", () => {
	assert.equal(ReviewText.encode(judged).trimEnd().split("\n").length, 2);
});

it("a written review reads back as what was written", () => {
	assert.deepEqual(ReviewText.decode(ReviewText.encode(judged)), judged);
});

it("a stored review reads back with every rule left", () => {
	assert.deepEqual(remainingIn(started), rulesNamed(everyRule));
});

it("what is recorded after the start is applied to the review when read", () => {
	assert.deepEqual(remainingIn(judged), rulesNamed(everyRuleAfterTheFirst));
});

it("nothing stored is a no review", () => {
	assert.deepEqual(nothingStored(), NoReview.create());
});

it("a file that cannot be written is a failed workdir", () => {
	assert.deepEqual(notWritable(), WorkdirFailed.create());
});
