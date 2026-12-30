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

const recordingHandler = (
	events: string[],
): Parameters<ThreadOperation["executeOn"]>[0] => ({
	resolveThread: (id: string): Effect.Effect<void> =>
		Effect.sync(() => {
			events.push(`resolve:${id}`);
		}),
	reopenThread: (id: string): Effect.Effect<void> =>
		Effect.sync(() => {
			events.push(`reopen:${id}`);
		}),
	verifyLink: (link: string): Effect.Effect<void> =>
		Effect.sync(() => {
			events.push(`verify:${link}`);
		}),
});

it("ThreadOperation freezes instances, dispatches each variant, and fails unsupported", () => {
	const events: string[] = [];
	const handler = recordingHandler(events);
	const ops = [
		ThreadOperation.resolve("t-1"),
		ThreadOperation.reopen("t-2"),
		ThreadOperation.verifyLink("#9"),
	];
	Effect.runSync(
		Effect.all(
			[...ops, ThreadOperation.none()].map((op) => op.executeOn(handler)),
		),
	);
	const unsupported = ops.map((op) =>
		Effect.runSync(Effect.flip(op.unsupported())),
	);

	assert.deepEqual(
		[ops.every(Object.isFrozen), events, unsupported],
		[
			true,
			["resolve:t-1", "reopen:t-2", "verify:#9"],
			[HostError, HostError, HostError],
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
		): Effect.Effect<void> =>
			Effect.sync(() => {
				calls.push([op, s]);
			}),
	};
	const resolveOp = ThreadOperation.resolve("t-1");
	Effect.runSync(ThreadOperation.none().applyVia(port, session));
	Effect.runSync(resolveOp.applyVia(port, session));

	assert.deepEqual(calls, [[resolveOp, session]]);
});
