import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { Page } from "../domain/page.ts";
import type { Rule } from "../domain/rule.ts";
import { Assignment } from "./assignment.ts";
import { Back } from "./back.ts";
import { Forward } from "./forward.ts";
import { NoPage } from "./no-page.ts";
import { NotAcknowledged } from "./not-acknowledged.ts";
import { NotDefined } from "./not-defined.ts";
import {
	acknowledgementSample,
	glossarySample,
	pageSample,
	probeSample,
	ruleSample,
	taskSample,
	termSample,
	verdictSample,
} from "./sample.test-support.ts";
import type { Task } from "./task.ts";
import type { Verdict } from "./verdict.ts";

const first: Rule = ruleSample("Stated purpose");
const second: Rule = ruleSample("Delete unused");
const pages: readonly Page[] = [pageSample(), pageSample()];
const task: Task = taskSample(probeSample("probe-1"), [first, second]);
const briefed: Assignment = Assignment.of(task);
const working: Assignment = briefed.after(acknowledgementSample(), pages);

it("the instructions are answered before they are acknowledged", () => {
	assert.equal(briefed.instructions(), task.instructions());
});

it("the rules are not answered before the instructions are acknowledged", () => {
	const refused = Effect.runSync(Effect.flip(briefed.rules()));

	assert.equal(refused instanceof NotAcknowledged, true);
});

it("the standing before an acknowledgement is the instructions", () => {
	assert.equal(
		Effect.runSync(Effect.flip(briefed.standing())),
		task.instructions(),
	);
});

it("an acknowledged assignment answers its rules", () => {
	assert.deepEqual(Effect.runSync(working.rules()), [first, second]);
});

it("an acknowledged assignment has every rule left to judge", () => {
	assert.deepEqual(Effect.runSync(working.standing()), [first, second]);
});

it("a judged rule is no longer left", () => {
	const judged: Assignment = working.after(verdictSample(first), pages);

	assert.deepEqual(Effect.runSync(judged.standing()), [second]);
});

it("a later verdict on the same rule replaces the earlier one", () => {
	const earlier: Verdict = verdictSample(first);
	const later: Verdict = verdictSample(first);
	const judged: Assignment = working.after(earlier, pages).after(later, pages);

	assert.deepEqual(judged.ledger().verdicts(), [later]);
});

it("an assignment with every rule judged has nothing left", () => {
	const judged: Assignment = working
		.after(verdictSample(first), pages)
		.after(verdictSample(second), pages);

	assert.deepEqual(judged.ledger().remaining(), []);
});

it("no page is answered before the instructions are acknowledged", () => {
	const turned: Assignment = briefed.after(Forward.create(), pages);
	const refused = Effect.runSync(Effect.flip(turned.pageIn(pages)));

	assert.equal(refused instanceof NotAcknowledged, true);
});

it("there is no page before the first turn", () => {
	const refused = Effect.runSync(Effect.flip(working.pageIn(pages)));

	assert.equal(refused instanceof NoPage, true);
});

it("turning forward answers the pages in order", () => {
	const once: Assignment = working.after(Forward.create(), pages);
	const twice: Assignment = once.after(Forward.create(), pages);

	assert.deepEqual(
		[
			Effect.runSync(once.pageIn(pages)).page(),
			Effect.runSync(twice.pageIn(pages)).page(),
		],
		pages,
	);
});

it("turning forward past the last page answers no page", () => {
	const past: Assignment = working
		.after(Forward.create(), pages)
		.after(Forward.create(), pages)
		.after(Forward.create(), pages);
	const refused = Effect.runSync(Effect.flip(past.pageIn(pages)));

	assert.equal(refused instanceof NoPage, true);
});

it("turning back answers the page before", () => {
	const back: Assignment = working
		.after(Forward.create(), pages)
		.after(Forward.create(), pages)
		.after(Back.create(), pages);

	assert.equal(Effect.runSync(back.pageIn(pages)).page(), pages[0]);
});

it("a term the glossary holds is defined", () => {
	const definition = Effect.runSync(
		glossarySample().definitionOf(termSample("ledger")),
	);

	assert.equal(typeof definition, "object");
});

it("a term the glossary does not hold is not defined", () => {
	const refused = Effect.runSync(
		Effect.flip(glossarySample().definitionOf(termSample("nothing"))),
	);

	assert.equal(refused instanceof NotDefined, true);
});
