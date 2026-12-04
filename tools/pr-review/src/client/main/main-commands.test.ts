import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	agent,
	emptyStore,
} from "../../controller/common/stand-in.test-support.ts";
import { MainController } from "../../controller/main/main-controller.ts";
import { Change } from "../../domain/change.ts";
import { createdDirCodec } from "../../domain/created-dir.ts";
import type { HandledUrl, Host, NotReviewable } from "../../domain/host.ts";
import type { HostError } from "../../domain/host-error.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { Outcome } from "../../domain/posting.ts";
import { pageOf, sessionAt, urlAt } from "../../domain/sample.test-support.ts";
import { Session } from "../../domain/session.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import { rulebookSample } from "../common/rulebook.test-support.ts";
import { rulesOver } from "../common/rules.ts";
import { type Commands, type Printed, run } from "../common/runner.ts";
import { mainTool } from "./main-commands.ts";

const savedSession = sessionAt("/work");
const change: Change = Change.of(
	urlAt("https://host.test/change"),
	savedSession,
	[pageOf("a page")],
);

const host: Host = {
	canHandle: (): Effect.Effect<HandledUrl> =>
		Effect.succeed({
			getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
				Effect.succeed({
					unpackTo: (): Effect.Effect<Change> => Effect.succeed(change),
				}),
		}),
	postReport: (
		_to: TargetUrl,
		outcome: Outcome,
	): Effect.Effect<Outcome, HostError> => Effect.succeed(outcome),
};

const tool = (): Commands =>
	mainTool(
		MainController.over(host, emptyStore(), agent),
		rulesOver(rulebookSample),
	);

const emptyWorkdir = (): string => mkdtempSync(join(tmpdir(), "main-cmd-"));

const session = Effect.runSync(
	createdDirCodec.encode(Session.directoryOf(savedSession)),
);

const standingIn = ({
	line,
	exitCode,
}: Printed): readonly (boolean | number)[] => [
	line.includes('"Stated purpose"'),
	line.includes('"posting":"pending"'),
	exitCode,
];

it("prepare answers how the new review stands", () => {
	const printed = Effect.runSync(
		run(tool(), ["prepare", "https://host.test/change", emptyWorkdir()]),
	);

	assert.deepEqual(standingIn(printed), [true, true, 0]);
});

it("prepare without a workdir is answered as not valid", () => {
	const printed = Effect.runSync(
		run(tool(), ["prepare", "https://host.test/change"]),
	);

	assert.deepEqual(printed, {
		line: '{"failure":"notValid"}\n',
		exitCode: 1,
	});
});

it("status of a session without a review is answered as no review", () => {
	assert.deepEqual(
		Effect.runSync(
			run(tool(), [
				"status",
				Effect.runSync(
					createdDirCodec.encode(Session.directoryOf(sessionAt("/work"))),
				),
			]),
		),
		{
			line: '{"failure":"noReview"}\n',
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
		[true, true, 0],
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
