import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Change } from "../domain/change.ts";
import { Forward } from "../domain/forward.ts";
import { HostError } from "../domain/host-error.ts";
import { NoReview } from "../domain/no-review.ts";
import { pageCodec } from "../domain/page.ts";
import type { PageView } from "../domain/page-view.ts";
import { Posted } from "../domain/posted.ts";
import type { Probe } from "../domain/probe.ts";
import { ProbeProgress } from "../domain/probe-progress.ts";
import type { Review } from "../domain/review.ts";
import type { Rule } from "../domain/rule.ts";
import type { Rules } from "../domain/rules.ts";
import {
	glossarySample,
	pageOf,
	ruleSample,
	sessionAt,
	urlAt,
} from "../domain/sample.test-support.ts";
import type { Session } from "../domain/session.ts";
import type { Probes } from "../domain/task.ts";
import {
	decodeProbeSession,
	encodePlaceSession,
} from "./persistence/session-place.ts";
import { decodeLedgerEntry } from "./persistence/stored-ledger.ts";
import {
	decodeStoredReview,
	encodeStoredProbe,
	encodeStoredStart,
} from "./persistence/stored-review.ts";
import { decodeTask } from "./sub/instructions-response.ts";

const workdir: Session = sessionAt("/work");
const probe: Probe = Effect.runSync(
	encodePlaceSession(workdir).pipe(
		Effect.flatMap((directory) =>
			decodeProbeSession({ name: "purpose", directory }),
		),
	),
);
const page = pageOf("a page");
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
const started: Review = Change.of(urlAt("https://host.test/change"), workdir, [
	page,
]).review(rules);
const stored = {
	start: Effect.runSync(encodeStoredStart(started)),
	posting: "posted" as const,
	probes: [
		Effect.runSync(
			encodeStoredProbe(
				probe,
				ProbeProgress.acknowledged(
					[Forward.create()],
					[
						Effect.runSync(
							decodeLedgerEntry({ rule: "Stated purpose", verdict: "clean" }),
						),
					],
				),
			),
		),
	],
};

const readBack = (): Review =>
	Effect.runSync(decodeStoredReview(stored)).reviewOf(rules.probesIn(workdir));

it("a review read back has the same rules left", () => {
	assert.deepEqual(
		readBack()
			.status()
			.remaining()
			.map((rule: Rule): string => rule.id),
		["Delete unused"],
	);
});

it("a review read back remembers that posting succeeded or failed", () => {
	const failed = Effect.runSync(
		decodeStoredReview({
			...stored,
			posting: "failed" as const,
		}),
	).reviewOf(rules.probesIn(workdir));

	assert.deepEqual(readBack().status().posts(), [Posted.create()]);
	assert.deepEqual(failed.status().posts(), [HostError.create()]);
});

it("a review read back is on the same page", () => {
	const foundPage = readBack()
		.pageOf(probe)
		.pipe(Effect.flatMap((found: PageView) => pageCodec.encode(found.page())));

	assert.equal(Effect.runSync(foundPage), "a page");
});

it("text that does not hold what a review was started from is not read", () => {
	const failed = Effect.runSync(
		Effect.flip(
			decodeStoredReview({
				start: { url: "", pages: [] },
				posting: "pending",
				probes: [],
			}),
		),
	);

	assert.equal(failed instanceof NoReview, true);
});
