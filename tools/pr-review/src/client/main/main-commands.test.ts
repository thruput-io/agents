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
	Probe,
	Rule,
	SubAgent,
} from "../../domain/index.ts";
import { Session } from "../../domain/session.ts";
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

const sessionPath = Effect.runSync(DirectoryPath.from("/work/s"));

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
			prepare: (session: Session): Effect.Effect<Session> => {
				seen.push(session.targetUrl());
				return Effect.succeed(Session.of(sessionPath, session.targetUrl()));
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
		(): AgentsProvider => ({ forSession: (): AgentsFactory => emptyAgents }),
	);

it("mainTool routes -h, prepare, and status commands directly to its controller", async () => {
	const dir = mkdtempSync(join(tmpdir(), "unit-main-cmd-"));
	const seen: TargetUrl[] = [];
	const commands = commandsFor(seen);
	const help = await Effect.runPromise(run(commands, ["-h"]));
	const prepared = await Effect.runPromise(
		run(commands, [
			"prepare",
			`{"url":"/repo@a..b","workdir":"${dir}","spawn":${spawnSpec}}`,
		]),
	);
	const status = await Effect.runPromise(
		run(commands, ["status", "/work/s__%2Frepo%40a..b"]),
	);
	const expectedSeen = [TargetUrl.of("/repo@a..b")];
	assert.deepEqual(
		[
			seen,
			help.exitCode,
			help.line.includes("prepare"),
			prepared.exitCode,
			prepared.line.includes('"/work/s"'),
			status.exitCode,
			status.line.includes("No silent catch"),
		],
		[expectedSeen, 0, true, 0, true, 0, true],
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
