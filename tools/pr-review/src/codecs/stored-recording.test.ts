import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Change } from "../domain/change.ts";
import { NoReview } from "../domain/no-review.ts";
import { ProbeProgress } from "../domain/probe-progress.ts";
import {
	glossarySample,
	probeSample,
	sessionAt,
	urlAt,
} from "../domain/sample.test-support.ts";
import type { Probes } from "../domain/task.ts";
import { decodeLedgerEntry } from "./persistence/stored-ledger.ts";
import {
	decodeStoredReview,
	encodeStoredProbe,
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

const sampleUnack = (): ProbeProgress => ProbeProgress.unacknowledged();

const sampleAck = (): ProbeProgress =>
	sampleUnack()
		.withAcknowledgement()
		.withForward([])
		.withVerdict(
			Effect.runSync(
				decodeLedgerEntry({
					rule: "Stated purpose",
					anchor: "a.ts:1",
					description: "Missing purpose",
				}),
			),
		)
		.withVerdict(
			Effect.runSync(
				decodeLedgerEntry({ rule: "Delete unused", verdict: "clean" }),
			),
		)
		.withVerdict(
			Effect.runSync(decodeLedgerEntry({ rule: "Available", verdict: "N/A" })),
		);

it("probe progress is written out as unacknowledged or acknowledged with page index and ledger", () => {
	assert.deepEqual(
		[
			Effect.runSync(encodeStoredProbe(probe, sampleUnack())),
			Effect.runSync(encodeStoredProbe(probe, sampleAck())),
		],
		[
			{ probe: "probe-1", progress: { acknowledged: false } },
			{
				probe: "probe-1",
				progress: {
					acknowledged: true,
					pageIndex: 1,
					ledger: [
						{
							rule: "Stated purpose",
							anchor: "a.ts:1",
							description: "Missing purpose",
						},
						{ rule: "Delete unused", verdict: "clean" },
						{ rule: "Available", verdict: "N/A" },
					],
				},
			},
		],
	);
});

it("a probe entry with an empty probe is not read", () => {
	const failed = Effect.runSync(
		Effect.flip(
			decodeStoredReview({
				start,
				posting: "pending",
				probes: [{ probe: "", progress: { acknowledged: false } }],
			}),
		),
	);

	assert.equal(failed instanceof NoReview, true);
});
