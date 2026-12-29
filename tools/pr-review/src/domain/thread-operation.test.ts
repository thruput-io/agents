import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { HostError } from "./errors.ts";
import { ThreadOperation } from "./thread-operation.ts";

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
	Effect.runSync(Effect.all(ops.map((op) => op.executeOn(handler))));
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
