import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Change } from "../domain/change.ts";
import { Forward } from "../domain/forward.ts";
import { HostError } from "../domain/host-error.ts";
import type { Page } from "../domain/page.ts";
import { Posted } from "../domain/posted.ts";
import type { Probe } from "../domain/probe.ts";
import type { Review } from "../domain/review.ts";
import type { Rule } from "../domain/rule.ts";
import {
	pageSample,
	ruleSample,
	urlSample,
} from "../domain/sample.test-support.ts";
import type { Session } from "../domain/session.ts";
import { Verdict } from "../domain/verdict.ts";
import {
	decodeAcknowledgement,
	encodeDefinition,
	encodePage,
	encodeRule,
} from "./domain-codecs.ts";
import { decodeProbeSession } from "./probe-session.ts";
import {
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
import { decodeTerm } from "./term.ts";

const workdir: Session = sessionAt("/work");
const probe: Probe = decodeProbeSession({
	name: "purpose",
	place: encodePlaceSession(workdir),
});
const sentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";
const started: Review = Change.of(urlSample(), workdir, [pageSample()]).review(
	decodeRulebook(rulebookSample),
);
const stored = {
	start: encodeStoredStart(started),
	recordings: [
		encodeStoredRecording([probe, decodeAcknowledgement(sentence)]),
		encodeStoredRecording([probe, Forward.create()]),
		encodeStoredRecording([probe, Verdict.on(ruleSample("Stated purpose"))]),
		encodeStoredRecording([probe, HostError.create()]),
		encodeStoredRecording([probe, Posted.create()]),
	],
};

const readBack = (): Review =>
	decodeStoredReview(stored).reviewOf(
		decodeRulebook(rulebookSample).probesIn(workdir),
	);

it("a review read back has the same rules left", () => {
	assert.deepEqual(
		readBack()
			.status()
			.remaining()
			.map((rule: Rule): string => encodeRule(rule)),
		everyRuleAfterTheFirst,
	);
});

it("a review read back remembers what happened to posting, in order", () => {
	assert.deepEqual(readBack().status().posts(), [
		HostError.create(),
		Posted.create(),
	]);
});

it("a review read back is on the same page", () => {
	const page = readBack()
		.assignmentOf(probe)
		.pipe(
			Effect.flatMap((assignment) => assignment.briefing().page()),
			Effect.map((found: Page): string => encodePage(found)),
		);

	assert.equal(Effect.runSync(page), "a page");
});

it("a review read back still defines its terms", () => {
	const defined = readBack()
		.assignmentOf(probe)
		.pipe(
			Effect.flatMap((assignment) =>
				assignment.briefing().definitionOf(decodeTerm("ledger")),
			),
			Effect.map((definition): string => encodeDefinition(definition)),
		);

	assert.equal(Effect.runSync(defined), "What a review has recorded.");
});

it("text that does not hold what a review was started from is not read", () => {
	assert.throws(() =>
		decodeStoredReview({
			start: { url: "", pages: [] },
			recordings: [],
		}),
	);
});
