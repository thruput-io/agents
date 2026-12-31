import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type {
	ReconcileChoiceOutput,
	ReconciledThreadRecordOutput,
	ThreadIdOutput,
	ThreadManifestOutput,
} from "../generated/domain/domain.g.ts";
import { DirectoryPath } from "./directory-path.ts";
import { HostError, NotValid, type UnknownFormat } from "./errors.ts";
import {
	manifestsOf,
	recordingThreadPort,
	sampleClosedCapped,
	sampleClosedFirst,
	sampleOpenRecord,
} from "./review-threads.test-support.ts";
import { ReviewThreads } from "./review-threads.ts";
import { Session } from "./session.ts";
import { TargetUrl } from "./target-url.ts";
import type {
	ThreadOperation,
	ThreadOperationPort,
} from "./thread-operation.ts";
import { ThreadReconciliation } from "./thread-reconciliation.ts";

const session = Session.of(
	Effect.runSync(DirectoryPath.from("/tmp/s")),
	TargetUrl.of("https://github.com/o/r/pull/1"),
);

const settledOpen: ReconciledThreadRecordOutput = {
	status: "settled",
	id: "t-1",
	ruleId: "No silent catch",
	anchor: { file: "src/a.ts", line: 1 },
};

const expectedSettledAndCapped: ThreadManifestOutput = {
	threads: [
		settledOpen,
		{
			status: "settled",
			id: "t-closed-1",
			ruleId: "Private constructor",
			anchor: { file: "src/b.ts" },
		},
		{
			status: "capped",
			id: "t-capped",
			ruleId: "No mutators",
			anchor: { file: "src/c.ts" },
		},
	],
};

const expectedRetainedPair: ThreadManifestOutput = {
	threads: [
		{
			status: "retained",
			id: "t-1",
			ruleId: "No silent catch",
			anchor: { file: "src/a.ts", line: 1 },
		},
		{
			status: "retained",
			id: "t-closed-1",
			ruleId: "Private constructor",
			anchor: { file: "src/b.ts" },
		},
	],
};

const failingPort: ThreadOperationPort = {
	applyThreadOperation: (): Effect.Effect<ThreadOperation, HostError> =>
		Effect.fail(HostError),
};

const threeThreads = ReviewThreads.of({
	threads: [sampleOpenRecord, sampleClosedFirst, sampleClosedCapped],
});

const applyWith =
	(port: ThreadOperationPort) =>
	(
		threads: ReviewThreads,
		choice: ReconcileChoiceOutput,
	): Promise<ReviewThreads> =>
		Effect.runPromise(
			ThreadReconciliation.of(choice).reconcileIn(threads, session, port),
		);

const failOf = (
	choice: ReconcileChoiceOutput,
	threads: ReviewThreads,
	port: ThreadOperationPort,
): Promise<NotValid | HostError | UnknownFormat> =>
	Effect.runPromise(
		Effect.flip(
			ThreadReconciliation.of(choice).reconcileIn(threads, session, port),
		),
	);

it("freezes factory and instances, resolves open threads, verifies links, and caps revisits", async () => {
	const events: ThreadIdOutput[] = [];
	const run = applyWith(recordingThreadPort(events));
	const choice = ThreadReconciliation.of({ id: "t-1", outcome: "resolved" });
	const t1 = await run(threeThreads, { id: "t-1", outcome: "resolved" });
	const t2 = await run(t1, {
		id: "t-closed-1",
		outcome: "verifiedLink",
		link: "#42",
	});
	const reconciled = await run(t2, { id: "t-capped", outcome: "capped" });
	assert.deepEqual(
		[
			Object.isFrozen(ThreadReconciliation),
			Object.isFrozen(choice),
			events,
			manifestsOf(reconciled),
		],
		[true, true, ["resolve:t-1", "verify:#42"], [expectedSettledAndCapped]],
	);
});

it("retains open threads without host mutation and reopens first-revisit closures", async () => {
	const events: ThreadIdOutput[] = [];
	const run = applyWith(recordingThreadPort(events));
	const twoThreads = ReviewThreads.of({
		threads: [sampleOpenRecord, sampleClosedFirst],
	});
	const t1 = await run(twoThreads, { id: "t-1", outcome: "retained" });
	const reconciled = await run(t1, { id: "t-closed-1", outcome: "reopen" });
	assert.deepEqual(
		[events, manifestsOf(reconciled)],
		[["reopen:t-closed-1"], [expectedRetainedPair]],
	);
});

it("blocks capped reopens and broken host links", async () => {
	const port = recordingThreadPort([]);
	const errors = await Promise.all([
		failOf({ id: "t-capped", outcome: "reopen" }, threeThreads, port),
		failOf(
			{ id: "t-closed-1", outcome: "verifiedLink", link: "#9" },
			threeThreads,
			failingPort,
		),
		failOf({ id: "t-closed-1", outcome: "capped" }, threeThreads, port),
	]);
	assert.deepEqual(errors, [NotValid, HostError, NotValid]);
});

it("rejects mismatched statuses, missing ids, settled threads, and empty manifests", async () => {
	const port = recordingThreadPort([]);
	const settled = ReviewThreads.of({ threads: [settledOpen] });
	const errors = await Promise.all([
		failOf({ id: "t-1", outcome: "reopen" }, threeThreads, port),
		failOf(
			{ id: "t-1", outcome: "verifiedLink", link: "#1" },
			threeThreads,
			port,
		),
		failOf({ id: "t-closed-1", outcome: "resolved" }, threeThreads, port),
		failOf({ id: "t-closed-1", outcome: "retained" }, threeThreads, port),
		failOf({ id: "missing", outcome: "resolved" }, threeThreads, port),
		failOf({ id: "t-1", outcome: "resolved" }, settled, port),
		failOf({ id: "t-1", outcome: "resolved" }, ReviewThreads.empty(), port),
	]);
	assert.deepEqual(errors, [
		NotValid,
		NotValid,
		NotValid,
		NotValid,
		NotValid,
		NotValid,
		NotValid,
	]);
});
