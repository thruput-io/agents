import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type {
	LedgerAnchorOutput,
	PendingThreadsManifestOutput,
	ReviewThreadRecordOutput,
	ThreadManifestOutput,
} from "../generated/domain/domain.g.ts";
import { Archive } from "./archive.ts";
import { DirectoryPath } from "./directory-path.ts";
import { HostError, NotValid } from "./errors.ts";
import { PackagedChange } from "./packaged-change.ts";
import { PriorReview } from "./prior-review.ts";
import { manifestsOf } from "./review-threads.test-support.ts";
import { ReviewThreads } from "./review-threads.ts";
import { Session } from "./session.ts";
import { TargetUrl } from "./target-url.ts";

const LINE_A = 10;
const LINE_C = 4;
const LINE_D = 8;
const LINE_E = 12;

const openRecord: ReviewThreadRecordOutput = {
	status: "open",
	id: "t-open",
	ruleId: "No silent catch",
	anchor: { file: "src/a.ts", line: LINE_A },
	revisit: "firstRevisit",
	comments: [{ author: "reviewer", body: "Catch swallows error." }],
};

const closedRecord: ReviewThreadRecordOutput = {
	status: "authorClosed",
	id: "t-closed",
	ruleId: "Private constructor",
	anchor: { file: "src/b.ts" },
	revisit: "reopenCapped",
	comments: [{ author: "author", body: "Tracked in #42" }],
};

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
			openRecord,
			closedRecord,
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
				{ file: "src/a.ts", line: LINE_A },
				{ file: "src/b.ts" },
				{ file: "src/c.ts", line: LINE_C },
			],
		],
	);
});

it("ReviewThreads.ensureReadyForDispatch rejects pending threads and allows reconciled or empty sets", async () => {
	const pending = ReviewThreads.of({ threads: [openRecord, closedRecord] });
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
			seen.push(`threads:${manifestsOf(attached)[0]?.threads.length}`);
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
	threads.deliverTo({
		acceptThreads: (
			_all: ThreadManifestOutput,
			onlyPending: PendingThreadsManifestOutput,
		): void => {
			out.push(onlyPending);
		},
	});
	return out;
};

it("ReviewThreads delivers pending subset and wraps reconciled manifests", async () => {
	const mixed = ReviewThreads.of({
		threads: [openRecord, closedRecord, settledRecord],
	});
	const session = Session.of(
		Effect.runSync(DirectoryPath.from("/tmp/s")),
		TargetUrl.of("/r@a..b"),
	);
	const updated = await Effect.runPromise(
		mixed.reconcile(
			session,
			{ applyTo: () => Effect.succeed({ threads: [settledRecord] }) },
			{ applyThreadOperation: () => Effect.fail(HostError) },
		),
	);

	assert.deepEqual(
		[pendingOf(mixed), manifestsOf(updated)],
		[[{ threads: [openRecord, closedRecord] }], [{ threads: [settledRecord] }]],
	);
});
