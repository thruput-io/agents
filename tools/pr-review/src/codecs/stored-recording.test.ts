import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Acknowledgement } from "../domain/acknowledgement.ts";
import { Back } from "../domain/back.ts";
import { Change } from "../domain/change.ts";
import { Forward } from "../domain/forward.ts";
import { HostError } from "../domain/host-error.ts";
import { NoReview } from "../domain/no-review.ts";
import { Posted } from "../domain/posted.ts";
import {
	glossarySample,
	probeSample,
	sessionAt,
	urlAt,
} from "../domain/sample.test-support.ts";
import type { Probes } from "../domain/task.ts";
import type { Verdict } from "../domain/verdict.ts";
import { decodeLedgerEntry } from "./persistence/stored-ledger.ts";
import {
	decodeStoredReview,
	encodeStoredRecording,
	encodeStoredStart,
} from "./persistence/stored-review.ts";

const probe = probeSample("probe-1");
const start = Effect.runSync(
	encodeStoredStart(
		Change.of(urlAt("https://host.test/change"), sessionAt("/work"), []).review(
			{
				probesIn: (): Probes => [],
				probesBeside: (): Probes => [],
				glossary: glossarySample,
			},
		),
	),
);

const sampleVerdicts = (): readonly Verdict[] => [
	Effect.runSync(
		decodeLedgerEntry({
			rule: "Stated purpose",
			anchor: "a.ts:1",
			description: "Missing purpose",
		}),
	),
	Effect.runSync(
		decodeLedgerEntry({ rule: "Delete unused", verdict: "clean" }),
	),
	Effect.runSync(decodeLedgerEntry({ rule: "Available", verdict: "N/A" })),
];

it("every recorded event is encoded as an append-only recording with full verdicts", () => {
	const events = [
		Acknowledgement.create(),
		Forward.create(),
		Back.create(),
		...sampleVerdicts(),
		Posted.create(),
		HostError.create(),
	];

	assert.deepEqual(
		events.map((event) => Effect.runSync(encodeStoredRecording(probe, event))),
		[
			{ probe: "probe-1", recorded: { acknowledged: true } },
			{ probe: "probe-1", recorded: "forward" },
			{ probe: "probe-1", recorded: "back" },
			{
				probe: "probe-1",
				recorded: {
					verdict: {
						rule: "Stated purpose",
						anchor: "a.ts:1",
						description: "Missing purpose",
					},
				},
			},
			{
				probe: "probe-1",
				recorded: { verdict: { rule: "Delete unused", verdict: "clean" } },
			},
			{
				probe: "probe-1",
				recorded: { verdict: { rule: "Available", verdict: "N/A" } },
			},
			{ probe: "probe-1", recorded: "posted" },
			{ probe: "probe-1", recorded: "host-error" },
		],
	);
});

it("a recording with an empty probe is not read", () => {
	const failed = Effect.runSync(
		Effect.flip(
			decodeStoredReview(
				{
					start,
					recordings: [{ probe: "", recorded: { acknowledged: true } }],
				},
				[],
			),
		),
	);

	assert.equal(failed instanceof NoReview, true);
});

it("a violation anchor without filename:line-number is rejected", () => {
	const missingLine = Effect.runSync(
		Effect.flip(
			decodeLedgerEntry({
				rule: "Stated purpose",
				anchor: "a.ts",
				description: "Missing purpose",
			}),
		),
	);
	const zeroLine = Effect.runSync(
		Effect.flip(
			decodeLedgerEntry({
				rule: "Stated purpose",
				anchor: "a.ts:0",
				description: "Missing purpose",
			}),
		),
	);

	assert.deepEqual(
		[missingLine !== undefined, zeroLine !== undefined],
		[true, true],
	);
});
