import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { notYetImplementedAgent } from "./not-yet-implemented.ts";

it("the agent stops on spawn", () => {
	assert.throws((): never => Effect.runSync(notYetImplementedAgent.spawn()), {
		message: "not yet implemented: Agent.spawn",
	});
});

it("the agent stops on terminate", () => {
	assert.throws(
		(): never => Effect.runSync(notYetImplementedAgent.terminate()),
		{ message: "not yet implemented: Agent.terminate" },
	);
});
