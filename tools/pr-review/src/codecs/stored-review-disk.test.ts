import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Change } from "../domain/change.ts";
import type { History } from "../domain/history.ts";
import type { Review } from "../domain/review.ts";
import type { Rule } from "../domain/rule.ts";
import { ruleSample, urlSample } from "../domain/sample.test-support.ts";
import { Verdict } from "../domain/verdict.ts";
import { RuleCodec } from "./domain-codecs.ts";
import { ProbeSessionCodec } from "./probe-session.ts";
import {
	everyRule,
	everyRuleAfterTheFirst,
	rulebookSample,
} from "./rulebook.test-support.ts";
import { RulebookCodec } from "./rulebook.ts";
import { sessionAt } from "./session.test-support.ts";
import { PlaceSessionCodec } from "./session.ts";
import {
	StoredRecordingCodec,
	StoredReviewCodec,
	StoredStartCodec,
} from "./stored-review.ts";

const probe = ProbeSessionCodec.decode({
	name: "purpose",
	place: PlaceSessionCodec.encode(sessionAt("/work")),
});
const review: Review = Change.of(urlSample(), sessionAt("/work"), []).review(
	RulebookCodec.decode(rulebookSample),
);
const started: History = StoredReviewCodec.decode({
	start: StoredStartCodec.encode(review),
	recordings: [],
});
const judged: History = StoredReviewCodec.decode({
	start: StoredStartCodec.encode(review),
	recordings: [
		StoredRecordingCodec.encode([
			probe,
			Verdict.on(ruleSample("Stated purpose")),
		]),
	],
});

const remainingIn = (history: History): readonly Rule[] =>
	history
		.reviewOf(RulebookCodec.decode(rulebookSample).probesIn(sessionAt("/work")))
		.status()
		.remaining();

const rulesNamed = (names: readonly string[]): readonly Rule[] =>
	names.map((name: string): Rule => RuleCodec.decode(name));

it("a probe leads to the place of its review", () => {
	assert.deepEqual(
		ProbeSessionCodec.encode(probe).place,
		PlaceSessionCodec.encode(sessionAt("/work")),
	);
});

it("a stored review reads back with every rule left", () => {
	assert.deepEqual(remainingIn(started), rulesNamed(everyRule));
});

it("what is recorded after the start is applied to the review when read", () => {
	assert.deepEqual(remainingIn(judged), rulesNamed(everyRuleAfterTheFirst));
});
