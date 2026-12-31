import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "./directory-path.ts";
import { HostError } from "./errors.ts";
import { Session } from "./session.ts";
import { TargetUrl } from "./target-url.ts";
import {
	ThreadOperation,
	type ThreadOperationPort,
} from "./thread-operation.ts";

interface RecordingHandler {
	readonly resolveThread: (id: string) => Effect.Effect<ThreadOperation>;
	readonly reopenThread: (id: string) => Effect.Effect<ThreadOperation>;
	readonly verifyLink: (link: string) => Effect.Effect<ThreadOperation>;
}

const recordingHandler = (
	events: string[],
	result: ThreadOperation,
): RecordingHandler => ({
	resolveThread: (id: string): Effect.Effect<ThreadOperation> =>
		Effect.sync(() => {
			events.push(`resolve:${id}`);
			return result;
		}),
	reopenThread: (id: string): Effect.Effect<ThreadOperation> =>
		Effect.sync(() => {
			events.push(`reopen:${id}`);
			return result;
		}),
	verifyLink: (link: string): Effect.Effect<ThreadOperation> =>
		Effect.sync(() => {
			events.push(`verify:${link}`);
			return result;
		}),
});

it("ThreadOperation freezes instances, dispatches each variant, and fails unsupported", () => {
	const events: string[] = [];
	const ops = [
		ThreadOperation.resolve("t-1"),
		ThreadOperation.reopen("t-2"),
		ThreadOperation.verifyLink("#9"),
	];
	const noneOp = ThreadOperation.none();
	const allOps = [...ops, noneOp];
	const executed = Effect.runSync(
		Effect.all(allOps.map((op) => op.executeOn(recordingHandler(events, op)))),
	);

	assert.deepEqual(
		[
			allOps.every(Object.isFrozen),
			executed,
			events,
			ops.map((op) => Effect.runSync(Effect.flip(op.unsupported()))),
			Effect.runSync(noneOp.unsupported()),
		],
		[
			true,
			allOps,
			["resolve:t-1", "reopen:t-2", "verify:#9"],
			[HostError, HostError, HostError],
			noneOp,
		],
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
	const noneResult = Effect.runSync(noneOp.applyVia(port, session));
	const resolveResult = Effect.runSync(resolveOp.applyVia(port, session));

	assert.deepEqual(
		[noneResult, resolveResult, calls],
		[noneOp, resolveOp, [[resolveOp, session]]],
	);
});
