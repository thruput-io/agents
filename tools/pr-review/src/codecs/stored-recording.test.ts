import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Back } from "../domain/back.ts";
import { Change } from "../domain/change.ts";
import { Forward } from "../domain/forward.ts";
import { HostError } from "../domain/host-error.ts";
import { Posted } from "../domain/posted.ts";
import type { Recorded } from "../domain/review.ts";
import {
	probeSample,
	ruleSample,
	sessionSample,
	urlSample,
} from "../domain/sample.test-support.ts";
import type { Probes } from "../domain/task.ts";
import { Verdict } from "../domain/verdict.ts";
import { AcknowledgementCodec } from "./domain-codecs.ts";
import {
	StoredRecordingCodec,
	StoredReviewCodec,
	StoredStartCodec,
} from "./stored-review.ts";

const probe = probeSample("probe-1");
const sentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";
const start = StoredStartCodec.encode(
	Change.of(urlSample(), sessionSample(), []).review({
		probesIn: (): Probes => [],
		probesBeside: (): Probes => [],
	}),
);

const recordings: readonly Recorded[] = [
	AcknowledgementCodec.decode(sentence),
	Verdict.on(ruleSample("Stated purpose")),
	Forward.create(),
	Back.create(),
	Posted.create(),
	HostError.create(),
];

it("each thing recorded is written out in a form of its own", () => {
	const written = recordings.map((recorded: Recorded) =>
		StoredRecordingCodec.encode([probe, recorded]),
	);

	assert.deepEqual(written, [
		{ probe: "probe-1", recorded: { acknowledgement: sentence } },
		{ probe: "probe-1", recorded: { verdict: { rule: "Stated purpose" } } },
		{ probe: "probe-1", recorded: "forward" },
		{ probe: "probe-1", recorded: "back" },
		{ probe: "probe-1", recorded: "posted" },
		{ probe: "probe-1", recorded: "host-error" },
	]);
});

it("a recording with an empty probe is not read", () => {
	assert.equal(
		StoredReviewCodec.safeDecode({
			start,
			recordings: [{ probe: "", recorded: "forward" }],
		}).success,
		false,
	);
});
