import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	decodeProbeSession,
	encodePlaceSession,
} from "../../codecs/persistence/session-place.ts";
import { decodeLedgerEntry } from "../../codecs/persistence/stored-ledger.ts";
import { Change } from "../../domain/change.ts";
import type { History } from "../../domain/history.ts";
import type { HistoryStore } from "../../domain/history-store.ts";
import { NoReview } from "../../domain/no-review.ts";
import { Posted } from "../../domain/posted.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Review } from "../../domain/review.ts";
import type { Rule } from "../../domain/rule.ts";
import type { Rules } from "../../domain/rules.ts";
import {
	acknowledgementSample,
	glossarySample,
	ruleSample,
	sessionAt,
	taskSample,
	urlAt,
} from "../../domain/sample.test-support.ts";
import type { Session } from "../../domain/session.ts";
import type { Probes } from "../../domain/task.ts";
import { diskStoreOver } from "./disk-store.ts";
import { filesOver, type Kept } from "./review-file.test-support.ts";

const workdir: Session = sessionAt("/work");
const probe: Probe = Effect.runSync(
	encodePlaceSession(workdir).pipe(
		Effect.flatMap((directory) =>
			decodeProbeSession({ name: "purpose", directory }),
		),
	),
);
const task = taskSample(probe, [
	ruleSample("Stated purpose"),
	ruleSample("Delete unused"),
]);
const rules: Rules = {
	probesIn: (): Probes => [task],
	probesBeside: (): Probes => [task],
	glossary: glossarySample,
};
const review: Review = Change.of(
	urlAt("https://host.test/change"),
	workdir,
	[],
).review(rules);

const storeOver = (kept: Kept): HistoryStore => diskStoreOver(filesOver(kept));

const remainingIdsOf = (found: History): readonly string[] =>
	found
		.reviewOf(rules.probesIn(workdir))
		.status()
		.remaining()
		.map((rule: Rule): string => rule.id);

it("a saved review is found in its workdir by a store that starts later", async () => {
	const kept: Kept = new Map();

	await Effect.runPromise(storeOver(kept).save(workdir, review));
	const found = await Effect.runPromise(storeOver(kept).inWorkdir(workdir));

	assert.deepEqual(remainingIdsOf(found), ["Stated purpose", "Delete unused"]);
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

	assert.deepEqual(remainingIdsOf(found), ["Stated purpose", "Delete unused"]);
});

it("what is appended is applied to the review when it is read again", async () => {
	const kept: Kept = new Map();

	await Effect.runPromise(storeOver(kept).save(workdir, review));
	await Effect.runPromise(
		storeOver(kept).append(probe, acknowledgementSample()),
	);
	const after = await Effect.runPromise(
		storeOver(kept).append(
			probe,
			Effect.runSync(
				decodeLedgerEntry({ rule: "Stated purpose", verdict: "clean" }),
			),
		),
	);

	assert.deepEqual(remainingIdsOf(after), ["Delete unused"]);
});

it("a recorded post updates the persisted posting state", async () => {
	const kept: Kept = new Map();

	await Effect.runPromise(storeOver(kept).save(workdir, review));
	const after = await Effect.runPromise(
		storeOver(kept).append(probe, Posted.create()),
	);

	assert.deepEqual(after.reviewOf(rules.probesIn(workdir)).status().posts(), [
		Posted.create(),
	]);
});
