import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { Answer } from "./answer.ts";
import type { Arguments } from "./command-line.ts";
import { type Commands, run } from "./runner.ts";

const commands: Commands = {
	answering: (): Effect.Effect<Answer, Answer> =>
		Effect.succeed({ remaining: ["yes"] }),
	refusing: (): Effect.Effect<Answer, Answer> =>
		Effect.fail({ failure: "refused" }),
	echoing: (commandArguments: Arguments): Effect.Effect<Answer, Answer> =>
		Effect.succeed({ remaining: [commandArguments.join(" ")] }),
};

it("an answer is printed as JSON with exit code 0", () => {
	assert.deepEqual(Effect.runSync(run(commands, ["answering"])), {
		line: '{"remaining":["yes"]}\n',
		exitCode: 0,
	});
});

it("a failure is printed as JSON with exit code 1", () => {
	assert.deepEqual(Effect.runSync(run(commands, ["refusing"])), {
		line: '{"failure":"refused"}\n',
		exitCode: 1,
	});
});

it("a command is handed the arguments after its name", () => {
	assert.deepEqual(Effect.runSync(run(commands, ["echoing", "one", "two"])), {
		line: '{"remaining":["one two"]}\n',
		exitCode: 0,
	});
});

it("a name that is no command is answered as not valid", () => {
	assert.deepEqual(Effect.runSync(run(commands, ["other"])), {
		line: '{"failure":"notValid"}\n',
		exitCode: 1,
	});
});

it("an empty command line is answered as not valid", () => {
	assert.deepEqual(Effect.runSync(run(commands, [])), {
		line: '{"failure":"notValid"}\n',
		exitCode: 1,
	});
});
