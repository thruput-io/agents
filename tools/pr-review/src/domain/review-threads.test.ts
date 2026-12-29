import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type {
	LedgerAnchorOutput,
	PendingThreadsManifestOutput,
	ReconciledThreadRecordOutput,
	ReviewThreadRecordOutput,
} from "../generated/domain/domain.g.ts";
import { Archive } from "./archive.ts";
import { NotValid } from "./errors.ts";
import { PackagedChange } from "./packaged-change.ts";
import { PriorReview } from "./prior-review.ts";
import {
	manifestsOf,
	sampleClosedCapped,
	sampleClosedFirst,
	sampleOpenRecord,
} from "./review-threads.test-support.ts";
import { ReviewThreads } from "./review-threads.ts";
import { TargetUrl } from "./target-url.ts";

const LINE_C = 4;
const LINE_D = 8;
const LINE_E = 12;

const retainedRecord: ReviewThreadRecordOutput = {
	status: "retained",
	id: "t-retained",
	ruleId: "No mutators",
	anchor: { file: "src/c.ts", line: LINE_C },
};

const settledRecord: ReviewThreadRecordOutput = {
	status: "settled",
	id: "t-settled",
	ruleId: "Wrap primitives",
	anchor: { file: "src/d.ts", line: LINE_D },
};

const cappedRecord: ReviewThreadRecordOutput = {
	status: "capped",
	id: "t-capped",
	ruleId: "Tell, don't ask",
	anchor: { file: "src/e.ts", line: LINE_E },
};

const activeAnchorsOf = (
	threads: ReviewThreads,
): readonly LedgerAnchorOutput[] => {
	const anchors: LedgerAnchorOutput[] = [];
	threads.deliverActiveAnchorsTo({
		acceptActiveAnchor: (anchor: LedgerAnchorOutput): void => {
			anchors.push(anchor);
		},
	});
	return anchors;
};

it("ReviewThreads deep-freezes manifest and delivers only open, authorClosed, and retained anchors", () => {
	const mixed = ReviewThreads.of({
		threads: [
			sampleOpenRecord,
			sampleClosedCapped,
			retainedRecord,
			settledRecord,
			cappedRecord,
		],
	});
	const freezeChecks = manifestsOf(mixed).map((m) => [
		Object.isFrozen(m),
		Object.isFrozen(m.threads),
	]);

	assert.deepEqual(
		[Object.isFrozen(mixed), freezeChecks, activeAnchorsOf(mixed)],
		[
			true,
			[[true, true]],
			[
				{ file: "src/a.ts", line: 1 },
				{ file: "src/c.ts" },
				{ file: "src/c.ts", line: LINE_C },
			],
		],
	);
});

it("ReviewThreads.ensureReadyForDispatch rejects pending threads and allows reconciled or empty sets", async () => {
	const pending = ReviewThreads.of({
		threads: [sampleOpenRecord, sampleClosedFirst],
	});
	const reconciled = ReviewThreads.of({
		threads: [retainedRecord, settledRecord, cappedRecord],
	});
	const outcomes = await Promise.all([
		Effect.runPromise(Effect.flip(pending.ensureReadyForDispatch())),
		Effect.runPromise(reconciled.ensureReadyForDispatch()),
		Effect.runPromise(ReviewThreads.empty().ensureReadyForDispatch()),
	]);

	assert.deepEqual(outcomes, [NotValid, undefined, undefined]);
});

const collectPriorTrace = (change: PackagedChange): readonly string[] => {
	const seen: string[] = [];
	change.deliverPriorArchiveTo({
		acceptPriorArchive: (arch: Archive): void => {
			seen.push(`prior:${arch.readBytes((b) => b[0])}`);
		},
	});
	change.deliverThreadsTo({
		acceptReviewThreads: (attached: ReviewThreads): void => {
			const count = manifestsOf(attached)
				.map((m) => m.threads.length)
				.join("");
			seen.push(`threads:${count}`);
		},
	});
	return seen;
};

it("PackagedChange delivers empty threads by default and delivers prior archive and threads on re-review", () => {
	const url = TargetUrl.of("https://github.com/o/r/pull/1");
	const initial = PackagedChange.of(
		url,
		Archive.of(new Uint8Array([1])),
		Archive.of(new Uint8Array([2])),
	);
	const prior = PriorReview.of(
		Archive.of(new Uint8Array([LINE_C])),
		ReviewThreads.of({ threads: [retainedRecord] }),
	);

	assert.deepEqual(
		[collectPriorTrace(initial), collectPriorTrace(initial.withPrior(prior))],
		[["threads:0"], [`prior:${LINE_C}`, "threads:1"]],
	);
});

const pendingOf = (
	threads: ReviewThreads,
): readonly PendingThreadsManifestOutput[] => {
	const out: PendingThreadsManifestOutput[] = [];
	threads.deliverPendingTo({
		acceptPendingThreads: (onlyPending: PendingThreadsManifestOutput): void => {
			out.push(onlyPending);
		},
	});
	return out;
};

const settledReplacement: ReconciledThreadRecordOutput = {
	status: "settled",
	id: "t-1",
	ruleId: "No silent catch",
	anchor: { file: "src/a.ts", line: 1 },
};

const settleStep: Parameters<typeof ReviewThreads.replacePending>[2] = {
	transform: () => Effect.succeed("settled"),
};

it("ReviewThreads delivers pending subset, replaces pending records, and rejects empty or settled ids", async () => {
	const mixed = ReviewThreads.of({
		threads: [sampleOpenRecord, settledRecord],
	});
	const replaced = await Effect.runPromise(
		ReviewThreads.replacePending(mixed, "t-1", settleStep),
	);
	const failures = await Promise.all([
		Effect.runPromise(
			Effect.flip(ReviewThreads.replacePending(mixed, "t-settled", settleStep)),
		),
		Effect.runPromise(
			Effect.flip(
				ReviewThreads.replacePending(ReviewThreads.empty(), "t-1", settleStep),
			),
		),
	]);

	assert.deepEqual(
		[pendingOf(mixed), manifestsOf(replaced), failures],
		[
			[{ threads: [sampleOpenRecord] }],
			[{ threads: [settledReplacement, settledRecord] }],
			[NotValid, NotValid],
		],
	);
});
