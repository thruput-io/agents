import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Change } from "../domain/change.ts";
import type { History } from "../domain/history.ts";
import type { Review } from "../domain/review.ts";
import type { Rule } from "../domain/rule.ts";
import { ruleSample, urlSample } from "../domain/sample.test-support.ts";
import { Verdict } from "../domain/verdict.ts";
import { decodeRule } from "./domain-codecs.ts";
import { decodeProbeSession, encodeProbeSession } from "./probe-session.ts";
import {
	everyRule,
	everyRuleAfterTheFirst,
	rulebookSample,
} from "./rulebook.test-support.ts";
import { decodeRulebook } from "./rulebook.ts";
import { sessionAt } from "./session.test-support.ts";
import { encodePlaceSession } from "./session.ts";
import {
	decodeStoredReview,
	encodeStoredRecording,
	encodeStoredStart,
} from "./stored-review.ts";

const probe = decodeProbeSession({
	name: "purpose",
	place: encodePlaceSession(sessionAt("/work")),
});
const review: Review = Change.of(urlSample(), sessionAt("/work"), []).review(
	decodeRulebook(rulebookSample),
);
const started: History = decodeStoredReview({
	start: encodeStoredStart(review),
	recordings: [],
});
const judged: History = decodeStoredReview({
	start: encodeStoredStart(review),
	recordings: [
		encodeStoredRecording([probe, Verdict.on(ruleSample("Stated purpose"))]),
	],
});

const remainingIn = (history: History): readonly Rule[] =>
	history
		.reviewOf(decodeRulebook(rulebookSample).probesIn(sessionAt("/work")))
		.status()
		.remaining();

const rulesNamed = (names: readonly string[]): readonly Rule[] =>
	names.map((name: string): Rule => decodeRule(name));

it("a probe leads to the place of its review", () => {
	assert.deepEqual(
		encodeProbeSession(probe).place,
		encodePlaceSession(sessionAt("/work")),
	);
});

it("a stored review reads back with every rule left", () => {
	assert.deepEqual(remainingIn(started), rulesNamed(everyRule));
});

it("what is recorded after the start is applied to the review when read", () => {
	assert.deepEqual(remainingIn(judged), rulesNamed(everyRuleAfterTheFirst));
});
