import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { rulebookSample } from "../../codecs/rulebook.test-support.ts";
import { RulebookCodec } from "../../codecs/rulebook.ts";
import { sessionAt } from "../../codecs/session.test-support.ts";
import { AskedSessionCodec } from "../../codecs/session.ts";
import {
	agent,
	emptyStore,
	host,
} from "../../controller/common/stand-in.test-support.ts";
import { MainController } from "../../controller/main/main-controller.ts";
import { type Commands, type Printed, run } from "../common/runner.ts";
import { mainTool } from "./main-commands.ts";

const tool = (): Commands =>
	mainTool(
		MainController.over(host, emptyStore(), agent),
		RulebookCodec.decode(rulebookSample),
	);

const emptyWorkdir = (): string => mkdtempSync(join(tmpdir(), "main-cmd-"));

const { session } = AskedSessionCodec.encode(sessionAt("/work"));

const standingIn = ({
	line,
	exitCode,
}: Printed): readonly (boolean | number)[] => [
	line.includes('"Stated purpose"'),
	line.includes('"posted":true'),
	line.includes('"postFailed":true'),
	exitCode,
];

it("prepare answers how the new review stands", () => {
	const printed = Effect.runSync(
		run(tool(), ["prepare", "https://host.test/change", emptyWorkdir()]),
	);

	assert.deepEqual(standingIn(printed), [true, false, false, 0]);
});

it("prepare without a workdir is answered as not valid", () => {
	const printed = Effect.runSync(
		run(tool(), ["prepare", "https://host.test/change"]),
	);

	assert.deepEqual(printed, {
		line: '{"failure":"not-valid"}\n',
		exitCode: 1,
	});
});

it("status of a session without a review is answered as no review", () => {
	assert.deepEqual(
		Effect.runSync(
			run(tool(), [
				"status",
				AskedSessionCodec.encode(sessionAt("/work")).session,
			]),
		),
		{
			line: '{"failure":"no-review"}\n',
			exitCode: 1,
		},
	);
});

it("status after prepare answers how the review stands", () => {
	const commands: Commands = tool();

	Effect.runSync(
		run(commands, ["prepare", "https://host.test/change", emptyWorkdir()]),
	);

	assert.deepEqual(
		standingIn(Effect.runSync(run(commands, ["status", session]))),
		[true, false, false, 0],
	);
});

it("-h names every command", () => {
	const { line } = Effect.runSync(run(tool(), ["-h"]));

	assert.deepEqual(
		["prepare", "status"].map((name: string): boolean =>
			line.includes(`"${name}":`),
		),
		[true, true],
	);
});
