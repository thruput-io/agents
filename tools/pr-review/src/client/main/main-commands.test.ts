import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	emptyLedger,
	type Ledger,
	type LedgerStub,
	stubPersistence,
	validatedWorkdirFor,
	workdirForStub,
} from "../../controller/common/stand-in.test-support.ts";
import { MainController } from "../../controller/main/main-controller.ts";
import type { AgentsFactory } from "../../domain/agent.ts";
import { Archive } from "../../domain/archive.ts";
import type {
	HostError,
	NotStarted,
	UnknownFormat,
	WorkdirFailed,
} from "../../domain/errors.ts";
import type {
	AgentsProvider,
	ChangeUnpacker,
	Host,
	NotReviewable,
	PackagedChange,
	Probe,
	Rule,
	SubAgent,
	TargetUrl,
	ValidatedWorkdir,
	Verdict,
} from "../../domain/index.ts";
import { run } from "../common/runner.ts";
import { mainTool } from "./main-commands.ts";

const sampleRule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow exceptions.",
};

const stub: LedgerStub = {
	acknowledged: Effect.void,
	read: Effect.succeed(emptyLedger),
	init: Effect.succeed(emptyLedger),
	assign: Effect.succeed({ ruleId: sampleRule.id, type: "clean" }),
	report: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
	verdicts: [],
};

const emptyZip = Archive.of(new Uint8Array());
const host: Host = {
	canHandle: (url: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> =>
		Effect.succeed(url),
	getChange: (url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.succeed({
			readArchives: (): Effect.Effect<
				readonly [TargetUrl, Archive, Archive],
				HostError
			> => Effect.succeed([url, emptyZip, emptyZip] as const),
		}),
	postReport: (
		_url: TargetUrl,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Verdict[], HostError> => Effect.succeed(verdicts),
};
const unpacker: ChangeUnpacker = {
	unpack: (): Effect.Effect<
		readonly [string, ValidatedWorkdir],
		HostError | WorkdirFailed
	> => Effect.succeed(["/work/s", validatedWorkdirFor(stub)] as const),
};
const agents: AgentsFactory = {
	spawn: (probe: Probe): Effect.Effect<SubAgent, NotStarted> =>
		Effect.succeed({
			terminate: (): Effect.Effect<Probe> => Effect.succeed(probe),
		}),
};

const agentsProvider: AgentsProvider = {
	forSession: (): AgentsFactory => agents,
};

const spawnSpec = [
	'{"template":["agent","<model>","<permission>"],',
	'"models":{"fast":"s","reasoning":"o"},',
	'"permissions":{"review-tool":[],"repo-read":[],"web":[]}}',
].join("");

it("mainTool routes -h, prepare, and status commands", async () => {
	const dir = mkdtempSync(join(tmpdir(), "unit-main-cmd-"));
	const commands = mainTool(
		MainController.over({
			host,
			unpacker,
			workdirOf: workdirForStub(stub),
			persistence: stubPersistence([sampleRule]),
		}),
		(): AgentsProvider => agentsProvider,
	);
	const help = await Effect.runPromise(run(commands, ["-h"]));
	const prepared = await Effect.runPromise(
		run(commands, [
			"prepare",
			`{"url":"/repo@a..b","workdir":"${dir}","spawn":${spawnSpec}}`,
		]),
	);
	const status = await Effect.runPromise(run(commands, ["status", "/work/s"]));

	assert.deepEqual(
		[
			help.exitCode,
			help.line.includes("prepare"),
			prepared.exitCode,
			prepared.line.includes('"/work/s"'),
			status.exitCode,
			status.line.includes("No silent catch"),
		],
		[0, true, 0, true, 0, true],
	);
});
