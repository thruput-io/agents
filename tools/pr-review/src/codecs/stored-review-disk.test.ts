import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Change } from "../domain/change.ts";
import type { History } from "../domain/history.ts";
import { ProbeProgress } from "../domain/probe-progress.ts";
import type { Review } from "../domain/review.ts";
import type { Rule } from "../domain/rule.ts";
import type { Rules } from "../domain/rules.ts";
import {
	glossarySample,
	ruleSample,
	sessionAt,
	urlAt,
} from "../domain/sample.test-support.ts";
import type { Probes } from "../domain/task.ts";
import {
	decodeProbeSession,
	encodePlaceSession,
	encodeProbeSession,
} from "./persistence/session-place.ts";
import { decodeLedgerEntry } from "./persistence/stored-ledger.ts";
import {
	decodeStoredReview,
	encodeStoredProbe,
	encodeStoredStart,
} from "./persistence/stored-review.ts";
import { decodeTask } from "./sub/instructions-response.ts";

const probe = Effect.runSync(
	encodePlaceSession(sessionAt("/work")).pipe(
		Effect.flatMap((directory) =>
			decodeProbeSession({ name: "purpose", directory }),
		),
	),
);
const task = decodeTask({
	probe,
	workflow: ["a step"],
	context: "a task",
	usage: ["rules probe"],
	request: "a request",
	rules: [ruleSample("Stated purpose"), ruleSample("Delete unused")],
});
const rules: Rules = {
	probesIn: (): Probes => [task],
	probesBeside: (): Probes => [task],
	glossary: glossarySample,
};
const review: Review = Change.of(
	urlAt("https://host.test/change"),
	sessionAt("/work"),
	[],
).review(rules);
const start = Effect.runSync(encodeStoredStart(review));
const started: History = Effect.runSync(
	decodeStoredReview({
		start,
		posting: "pending",
		probes: [],
	}),
);
const judged: History = Effect.runSync(
	decodeStoredReview({
		start,
		posting: "pending",
		probes: [
			Effect.runSync(
				encodeStoredProbe(
					probe,
					ProbeProgress.acknowledged(
						[],
						[
							Effect.runSync(
								decodeLedgerEntry({ rule: "Stated purpose", verdict: "clean" }),
							),
						],
					),
				),
			),
		],
	}),
);

const remainingIdsIn = (history: History): readonly string[] =>
	history
		.reviewOf(rules.probesIn(sessionAt("/work")))
		.status()
		.remaining()
		.map((rule: Rule): string => rule.id);

it("a probe leads to the place of its review", () => {
	assert.deepEqual(
		Effect.runSync(encodeProbeSession(probe)).directory,
		Effect.runSync(encodePlaceSession(sessionAt("/work"))),
	);
});

it("a stored review reads back with every rule left", () => {
	assert.deepEqual(remainingIdsIn(started), [
		"Stated purpose",
		"Delete unused",
	]);
});

it("what is recorded after the start is applied to the review when read", () => {
	assert.deepEqual(remainingIdsIn(judged), ["Delete unused"]);
});
