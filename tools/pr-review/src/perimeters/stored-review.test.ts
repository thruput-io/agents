import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Change } from "../domain/change.ts";
import { Forward } from "../domain/forward.ts";
import type { History } from "../domain/history.ts";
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
import type { StoredReview } from "../generated/perimeters/stored-review.g.ts";
import { probeIn } from "./probe-session.ts";
import {
	everyRuleAfterTheFirst,
	rulebookSample,
} from "./rulebook.test-support.ts";
import { rulesOver } from "./rulebook.ts";
import { sessionAt } from "./session.test-support.ts";
import { historyFrom, storedRecording, storedStart } from "./stored-review.ts";
import { TermCodec } from "./term.ts";
import { AcknowledgementCodec, PageCodec, RuleCodec } from "./values.ts";

const workdir: Session = sessionAt("/work");
const probe: Probe = probeIn(workdir, "purpose");
const sentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";
const started: Review = Change.of(urlSample(), [pageSample()]).review(
	rulesOver(rulebookSample).probesIn(workdir),
);
const stored: StoredReview = {
	start: storedStart(started),
	recordings: [
		storedRecording(probe, AcknowledgementCodec.decode(sentence)),
		storedRecording(probe, Forward.create()),
		storedRecording(probe, Verdict.on(ruleSample("Stated purpose"))),
		storedRecording(probe, HostError.create()),
		storedRecording(probe, Posted.create()),
	],
};

const readBack = (): Review =>
	historyFrom(stored).reviewOf(rulesOver(rulebookSample).probesIn(workdir));

it("a review read back has the same rules left", () => {
	assert.deepEqual(
		readBack()
			.status()
			.remaining.map((rule: Rule): string => RuleCodec.encode(rule)),
		everyRuleAfterTheFirst,
	);
});

it("a review read back remembers what happened to posting, in order", () => {
	assert.deepEqual(
		readBack()
			.status()
			.posts.map((post): boolean => post instanceof Posted),
		[false, true],
	);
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
			Effect.map((definition): string => typeof definition),
		);

	assert.equal(Effect.runSync(defined), "object");
});

it("text that does not hold what a review was started from is not read", () => {
	assert.throws(
		(): History =>
			historyFrom({ start: { url: "", pages: [] }, recordings: [] }),
	);
});
