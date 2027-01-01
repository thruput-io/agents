import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { AgentsFactory } from "../../domain/agent.ts";
import { DirectoryPath } from "../../domain/directory-path.ts";
import type {
	AgentsProvider,
	ContextSelection,
	NotStarted,
	PreparedReview,
	Probe,
	Rule,
	SubAgent,
} from "../../domain/index.ts";
import { ReviewThreads } from "../../domain/review-threads.ts";
import { Session } from "../../domain/session.ts";
import { Surface } from "../../domain/surface.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { type Commands, run } from "../common/runner.ts";
import { mainTool } from "./main-commands.ts";

const sampleRule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow exceptions.",
};

const sessionPath = Effect.runSync(
	DirectoryPath.from("/work/s__%2Frepo%40a..b"),
);
const sampleSurface = Surface.of([
	{
		path: "src/a.ts",
		fragments: [
			{
				kind: "surface",
				side: "head",
				lines: [{ idToReportViolationOn: "src/a.ts:1", text: "const a = 1;" }],
			},
		],
	},
]);

const emptyAgents: AgentsFactory = {
	spawn: (probe: Probe): Effect.Effect<SubAgent, NotStarted> =>
		Effect.succeed({
			terminate: (): Effect.Effect<Probe> => Effect.succeed(probe),
			acknowledge: (): Effect.Effect<void> => Effect.void,
		}),
};

const spawnSpec = [
	'{"template":["agent","<model>","<permission>"],',
	'"models":{"fast":"s","reasoning":"o"},',
	'"permissions":{"review-tool":["a"],"repo-read":["b"],"web":["c"]}}',
].join("");

const commandsFor = (seen: TargetUrl[]): Commands =>
	mainTool(
		{
			prepare: (session: Session): Effect.Effect<PreparedReview> => {
				seen.push(session.targetUrl());
				return Effect.succeed(
					sampleSurface.preparedFor(
						Session.of(sessionPath, session.targetUrl()),
						ReviewThreads.empty(),
					),
				);
			},
			dispatch: (
				session: Session,
				_selection: ContextSelection,
			): Effect.Effect<Session> => Effect.succeed(session),
			status: (
				session: Session,
			): Effect.Effect<readonly [DirectoryPath, readonly Rule[]]> =>
				Effect.succeed([session.directory(), [sampleRule]] as const),
		},
		{
			providerFor: (): AgentsProvider => ({
				forSession: (): AgentsFactory => emptyAgents,
			}),
		},
	);

const expectedPreparedLine = [
	'{"session":"/work/s__%2Frepo%40a..b",',
	'"checkout":"/work/s__%2Frepo%40a..b/repo",',
	'"changedFiles":["src/a.ts"],"threads":[]}\n',
].join("");

it("mainTool routes -h, prepare, and status commands directly to its controller", async () => {
	const dir = mkdtempSync(join(tmpdir(), "unit-main-cmd-"));
	const seen: TargetUrl[] = [];
	const commands = commandsFor(seen);
	const help = await Effect.runPromise(run(commands, ["-h"]));
	const prepared = await Effect.runPromise(
		run(commands, ["prepare", `{"url":"/repo@a..b","workdir":"${dir}"}`]),
	);
	const status = await Effect.runPromise(
		run(commands, ["status", "/work/s__%2Frepo%40a..b"]),
	);

	assert.deepEqual(
		[
			seen,
			help.exitCode,
			help.line.includes('"dispatch":'),
			prepared.exitCode,
			prepared.line,
			status.exitCode,
			status.line.includes("No silent catch"),
		],
		[[TargetUrl.of("/repo@a..b")], 0, true, 0, expectedPreparedLine, 0, true],
	);
});

it("mainTool routes dispatch to its controller", async () => {
	const commands = commandsFor([]);
	const dispatched = await Effect.runPromise(
		run(commands, [
			"dispatch",
			`{"session":"/work/s__%2Frepo%40a..b","contextFiles":["src/a.ts"],"spawn":${spawnSpec}}`,
		]),
	);

	assert.deepEqual(
		[dispatched.exitCode, dispatched.line],
		[0, '{"session":"/work/s__%2Frepo%40a..b"}\n'],
	);
});
