import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Acknowledgement } from "../domain/acknowledgement.ts";
import { Back } from "../domain/back.ts";
import { Change } from "../domain/change.ts";
import { Forward } from "../domain/forward.ts";
import { HostError } from "../domain/host-error.ts";
import { NoReview } from "../domain/no-review.ts";
import type { PageView } from "../domain/page-view.ts";
import { Posted } from "../domain/posted.ts";
import type { Probe } from "../domain/probe.ts";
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
	encodeStoredRecording,
	encodeStoredStart,
} from "./persistence/stored-review.ts";
import { decodeRulebook, decodeTask } from "./sub/instructions-response.ts";

const workdir: Session = sessionAt("/work");
const probe: Probe = Effect.runSync(
	encodePlaceSession(workdir).pipe(
		Effect.flatMap((directory) =>
			decodeProbeSession({ name: "purpose", directory }),
		),
	),
);
const page = pageOf("a page");
const secondPage = pageOf("a second page");
const task = decodeTask({
	probe,
	workflow: ["a step"],
	context: "a task",
	usage: ["rules probe"],
	request: "a request",
	rulebook: decodeRulebook([
		ruleSample("Stated purpose"),
		ruleSample("Delete unused"),
	]),
	group: "Purpose",
});
const rules: Rules = {
	probesIn: (): Probes => [task],
	probesBeside: (): Probes => [task],
	glossary: glossarySample,
};
const started: Review = Change.of(urlAt("https://host.test/change"), workdir, [
	page,
	secondPage,
]).review(rules);
const stored = {
	start: Effect.runSync(encodeStoredStart(started)),
	recordings: [
		Effect.runSync(encodeStoredRecording(probe, Acknowledgement.create())),
		Effect.runSync(encodeStoredRecording(probe, Forward.create())),
		Effect.runSync(encodeStoredRecording(probe, Forward.create())),
		Effect.runSync(encodeStoredRecording(probe, Back.create())),
		Effect.runSync(
			encodeStoredRecording(
				probe,
				Effect.runSync(
					decodeLedgerEntry({ rule: "Stated purpose", verdict: "clean" }),
				),
			),
		),
		Effect.runSync(encodeStoredRecording(probe, Posted.create())),
	],
};

const readBack = (): Review =>
	Effect.runSync(decodeStoredReview(stored, [page, secondPage])).reviewOf(
		rules.probesIn(workdir),
	);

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
		decodeStoredReview(
			{
				start: stored.start,
				recordings: [
					Effect.runSync(encodeStoredRecording(probe, HostError.create())),
				],
			},
			[page, secondPage],
		),
	).reviewOf(rules.probesIn(workdir));

	assert.deepEqual(readBack().status().posts(), [Posted.create()]);
	assert.deepEqual(failed.status().posts(), [HostError.create()]);
});

it("a review read back is on the same page", () => {
	const foundPage = readBack()
		.pageOf(probe)
		.pipe(Effect.map((found: PageView) => found.page().text));

	assert.equal(Effect.runSync(foundPage), "a page");
});

it("text that does not hold what a review was started from is not read", () => {
	const failed = Effect.runSync(
		Effect.flip(
			decodeStoredReview(
				{
					start: { url: "" },
					recordings: [],
				},
				[],
			),
		),
	);

	assert.equal(failed instanceof NoReview, true);
});
