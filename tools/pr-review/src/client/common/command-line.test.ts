import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { commandLineOf } from "./command-line.ts";

it("a command line dispatches its name and frozen arguments to a target", () => {
	const parsed = Effect.runSync(commandLineOf(["prepare", "one", "two"]));
	const received: Array<string | readonly string[] | boolean> = [];
	const answer = Effect.runSync(
		parsed.dispatchTo({
			dispatch: (name: string, args: readonly string[]) => {
				received.push(name, args, Object.isFrozen(args));
				return Effect.succeed({ failure: "notValid" });
			},
		}),
	);

	assert.deepEqual(
		[received, answer],
		[["prepare", ["one", "two"], true], { failure: "notValid" }],
	);
});

it("an empty command line is not valid", () => {
	const refused = Effect.runSync(Effect.flip(commandLineOf([])));

	assert.equal(
		refused.message,
		"✖ Invalid input: expected string, received undefined",
	);
});
