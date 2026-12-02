import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { RuleCodec } from "../../codecs/domain-codecs.ts";
import { ProbeSessionCodec } from "../../codecs/probe-session.ts";
import {
	everyRule,
	everyRuleAfterTheFirst,
	rulebookSample,
} from "../../codecs/rulebook.test-support.ts";
import { RulebookCodec } from "../../codecs/rulebook.ts";
import { sessionAt } from "../../codecs/session.test-support.ts";
import { PlaceSessionCodec } from "../../codecs/session.ts";
import { Change } from "../../domain/change.ts";
import type { History } from "../../domain/history.ts";
import type { HistoryStore } from "../../domain/history-store.ts";
import { NoReview } from "../../domain/no-review.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Review } from "../../domain/review.ts";
import type { Rule } from "../../domain/rule.ts";
import { ruleSample, urlSample } from "../../domain/sample.test-support.ts";
import type { Session } from "../../domain/session.ts";
import { Verdict } from "../../domain/verdict.ts";
import { diskStoreOver } from "./disk-store.ts";
import { filesOver, type Kept } from "./review-file.test-support.ts";

const workdir: Session = sessionAt("/work");
const probe: Probe = ProbeSessionCodec.decode({
	name: "purpose",
	place: PlaceSessionCodec.encode(workdir),
});
const purpose: Rule = ruleSample("Stated purpose");
const review: Review = Change.of(urlSample(), workdir, []).review(
	RulebookCodec.decode(rulebookSample),
);

const storeOver = (kept: Kept): HistoryStore => diskStoreOver(filesOver(kept));

const remainingOf = (found: History): readonly Rule[] =>
	found
		.reviewOf(RulebookCodec.decode(rulebookSample).probesIn(workdir))
		.status()
		.remaining();

const rulesNamed = (names: readonly string[]): readonly Rule[] =>
	names.map((name: string): Rule => RuleCodec.decode(name));

it("a saved review is found in its workdir by a store that starts later", async () => {
	const kept: Kept = new Map();

	await Effect.runPromise(storeOver(kept).save(workdir, review));
	const found = await Effect.runPromise(storeOver(kept).inWorkdir(workdir));

	assert.deepEqual(remainingOf(found), rulesNamed(everyRule));
});

it("a workdir nothing was saved in holds no review", async () => {
	const missing = await Effect.runPromise(
		Effect.flip(storeOver(new Map()).inWorkdir(workdir)),
	);

	assert.deepEqual(missing, NoReview.create());
});

it("a probe finds the history of its review in the workdir it leads to", async () => {
	const kept: Kept = new Map();

	await Effect.runPromise(storeOver(kept).save(workdir, review));
	const found = await Effect.runPromise(storeOver(kept).ofProbe(probe));

	assert.deepEqual(remainingOf(found), rulesNamed(everyRule));
});

it("what is appended is applied to the review when it is read again", async () => {
	const kept: Kept = new Map();

	await Effect.runPromise(storeOver(kept).save(workdir, review));
	const after = await Effect.runPromise(
		storeOver(kept).append(probe, Verdict.on(purpose)),
	);

	assert.deepEqual(remainingOf(after), rulesNamed(everyRuleAfterTheFirst));
});
