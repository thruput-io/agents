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
	AcknowledgementCodec,
	DefinitionCodec,
	PageCodec,
	RuleCodec,
} from "./domain-codecs.ts";
import { ProbeSessionCodec } from "./probe-session.ts";
import {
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
import { TermCodec } from "./term.ts";

const workdir: Session = sessionAt("/work");
const probe: Probe = ProbeSessionCodec.decode({
	name: "purpose",
	place: PlaceSessionCodec.encode(workdir),
});
const sentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";
const started: Review = Change.of(urlSample(), workdir, [pageSample()]).review(
	RulebookCodec.decode(rulebookSample),
);
const stored = {
	start: StoredStartCodec.encode(started),
	recordings: [
		StoredRecordingCodec.encode([probe, AcknowledgementCodec.decode(sentence)]),
		StoredRecordingCodec.encode([probe, Forward.create()]),
		StoredRecordingCodec.encode([
			probe,
			Verdict.on(ruleSample("Stated purpose")),
		]),
		StoredRecordingCodec.encode([probe, HostError.create()]),
		StoredRecordingCodec.encode([probe, Posted.create()]),
	],
};

const readBack = (): Review =>
	StoredReviewCodec.decode(stored).reviewOf(
		RulebookCodec.decode(rulebookSample).probesIn(workdir),
	);

it("a review read back has the same rules left", () => {
	assert.deepEqual(
		readBack()
			.status()
			.remaining()
			.map((rule: Rule): string => RuleCodec.encode(rule)),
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
			Effect.map((found: Page): string => PageCodec.encode(found)),
		);

	assert.equal(Effect.runSync(page), "a page");
});

it("a review read back still defines its terms", () => {
	const defined = readBack()
		.assignmentOf(probe)
		.pipe(
			Effect.flatMap((assignment) =>
				assignment.briefing().definitionOf(TermCodec.decode("ledger")),
			),
			Effect.map((definition): string => DefinitionCodec.encode(definition)),
		);

	assert.equal(Effect.runSync(defined), "What a review has recorded.");
});

it("text that does not hold what a review was started from is not read", () => {
	assert.equal(
		StoredReviewCodec.safeDecode({
			start: { url: "", pages: [] },
			recordings: [],
		}).success,
		false,
	);
});
