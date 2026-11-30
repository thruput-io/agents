import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Change } from "../../domain/change.ts";
import { NoReview } from "../../domain/no-review.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Review } from "../../domain/review.ts";
import type { ReviewStore } from "../../domain/review-store.ts";
import type { Rule } from "../../domain/rule.ts";
import { ruleSample, urlSample } from "../../domain/sample.test-support.ts";
import { Session } from "../../domain/session.ts";
import { Verdict } from "../../domain/verdict.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import { probeIn } from "../../perimeters/probe-session.ts";
import {
	everyRule,
	everyRuleAfterTheFirst,
	purposeRules,
	rulebookSample,
} from "../../perimeters/rulebook.test-support.ts";
import { probesIn } from "../../perimeters/rulebook.ts";
import { sessionAt } from "../../perimeters/session.test-support.ts";
import { prepareDto } from "../../perimeters/session.ts";
import { RuleCodec } from "../../perimeters/values.ts";
import { diskStoreOver } from "./disk-store.ts";
import { filesOver, type Kept, readOnly } from "./review-file.test-support.ts";

const workdir: Session = sessionAt("/work");
const probe: Probe = probeIn(workdir, "purpose");
const purpose: Rule = ruleSample("Stated purpose");
const review: Review = Change.of(urlSample(), []).review(
	probesIn(rulebookSample)(workdir),
);

const storeOver = (kept: Kept): ReviewStore =>
	diskStoreOver(filesOver(kept), rulebookSample);

const remainingOf = (found: Review): readonly Rule[] =>
	found.status().remaining;

const rulesNamed = (names: readonly RuleCodecText[]): readonly Rule[] =>
	names.map((name: RuleCodecText): Rule => RuleCodec.decode(name));

type RuleCodecText = ReturnType<typeof RuleCodec.encode>;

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

it("a probe finds its assignment in the workdir it leads to", async () => {
	const kept: Kept = new Map();

	await Effect.runPromise(storeOver(kept).save(workdir, review));
	const assignment = await Effect.runPromise(storeOver(kept).ofProbe(probe));

	assert.deepEqual(assignment.ledger().remaining, rulesNamed(purposeRules));
});

it("what is appended is applied to the review when it is read again", async () => {
	const kept: Kept = new Map();

	await Effect.runPromise(storeOver(kept).save(workdir, review));
	const after = await Effect.runPromise(
		storeOver(kept).append(probe, Verdict.on(purpose)),
	);

	assert.deepEqual(remainingOf(after), rulesNamed(everyRuleAfterTheFirst));
});

it("a probe the review does not know appends nothing", async () => {
	const kept: Kept = new Map();

	await Effect.runPromise(storeOver(kept).save(workdir, review));
	const saved = structuredClone(kept);
	const missing = await Effect.runPromise(
		Effect.flip(
			storeOver(kept).append(probeIn(workdir, "bugs"), Verdict.on(purpose)),
		),
	);

	assert.deepEqual([missing, kept], [NoReview.create(), saved]);
});

it("a review is saved in the directory the store created for it", async () => {
	const kept: Kept = new Map();
	const session = await Effect.runPromise(
		storeOver(kept)
			.created(
				prepareDto({
					url: "https://host.test/change",
					workdir: "/chosen",
				}).toDomain().workdir,
			)
			.pipe(Effect.map(Session.in)),
	);

	await Effect.runPromise(storeOver(kept).save(session, review));
	const found = await Effect.runPromise(storeOver(kept).inWorkdir(session));

	assert.deepEqual(remainingOf(found), rulesNamed(everyRule));
});

it("a directory that cannot be created is a failed workdir", async () => {
	const failed = await Effect.runPromise(
		Effect.flip(
			diskStoreOver(readOnly(new Map()), rulebookSample).created(
				prepareDto({
					url: "https://host.test/change",
					workdir: "/chosen",
				}).toDomain().workdir,
			),
		),
	);

	assert.deepEqual(failed, WorkdirFailed.create());
});

it("a review that cannot be written is a failed workdir", async () => {
	const failed = await Effect.runPromise(
		Effect.flip(
			diskStoreOver(readOnly(new Map()), rulebookSample).save(workdir, review),
		),
	);

	assert.deepEqual(failed, WorkdirFailed.create());
});

it("a recording that cannot be appended is a failed workdir", async () => {
	const kept: Kept = new Map();

	await Effect.runPromise(storeOver(kept).save(workdir, review));
	const failed = await Effect.runPromise(
		Effect.flip(
			diskStoreOver(readOnly(kept), rulebookSample).append(
				probe,
				Verdict.on(purpose),
			),
		),
	);

	assert.deepEqual(failed, WorkdirFailed.create());
});
