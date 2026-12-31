import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "./directory-path.ts";
import { HostError } from "./errors.ts";
import {
	recordingHandler,
	sentinelOperation,
} from "./review-threads.test-support.ts";
import { Session } from "./session.ts";
import { TargetUrl } from "./target-url.ts";
import {
	ThreadOperation,
	type ThreadOperationPort,
} from "./thread-operation.ts";

it("ThreadOperation freezes operations and primitives and dispatches each variant", () => {
	const events: string[] = [];
	const frozenInputs: boolean[] = [];
	const noneOp = ThreadOperation.none();
	const allOps = [
		ThreadOperation.resolve("t-1"),
		ThreadOperation.reopen("t-2"),
		ThreadOperation.verifyLink("#9"),
		noneOp,
	];
	const executed = Effect.runSync(
		Effect.all(
			allOps.map((op) => op.executeOn(recordingHandler(events, frozenInputs))),
		),
	);

	assert.deepEqual(
		[allOps.every(Object.isFrozen), frozenInputs, executed, events],
		[
			true,
			[true, true, true],
			[sentinelOperation, sentinelOperation, sentinelOperation, noneOp],
			["resolve:t-1", "reopen:t-2", "verify:#9"],
		],
	);
});

it("ThreadOperation.unsupported rejects remote ops and succeeds on none", () => {
	const noneOp = ThreadOperation.none();
	const unsupported = [
		ThreadOperation.resolve("t-1"),
		ThreadOperation.reopen("t-2"),
		ThreadOperation.verifyLink("#9"),
	].map((op) => Effect.runSync(Effect.flip(op.unsupported())));

	assert.deepEqual(
		[unsupported, Effect.runSync(noneOp.unsupported())],
		[[HostError, HostError, HostError], noneOp],
	);
});

it("ThreadOperation.applyVia forwards remote ops to port and skips port on none", () => {
	const session = Session.of(
		Effect.runSync(DirectoryPath.from("/tmp/s")),
		TargetUrl.of("https://github.com/o/r/pull/1"),
	);
	const calls: [ThreadOperation, Session][] = [];
	const port: ThreadOperationPort = {
		applyThreadOperation: (
			op: ThreadOperation,
			s: Session,
		): Effect.Effect<ThreadOperation> =>
			Effect.sync(() => {
				calls.push([op, s]);
				return op;
			}),
	};
	const noneOp = ThreadOperation.none();
	const resolveOp = ThreadOperation.resolve("t-1");
	const out = [noneOp, resolveOp].map((op) =>
		Effect.runSync(op.applyVia(port, session)),
	);

	assert.deepEqual([out, calls], [[noneOp, resolveOp], [[resolveOp, session]]]);
});
