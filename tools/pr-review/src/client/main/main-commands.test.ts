import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { MainController } from "../../controller/main/main-controller.ts";
import { Archive } from "../../domain/archive.ts";
import { DomainModel } from "../../domain/domain-model.ts";
import { DomainPermissions } from "../../domain/domain-permissions.ts";
import type {
	HostError,
	NotAssigned,
	NotStarted,
	UnknownFormat,
	WorkdirFailed,
} from "../../domain/errors.ts";
import type {
	AgentsFactory,
	ChangeUnpacker,
	Host,
	NotReviewable,
	PackagedChange,
	Persistence,
	Probe,
	ProbesFile,
	Rule,
	Rules,
	SubAgent,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { Instructions } from "../../domain/instructions.ts";
import type { ProbeDir } from "../../domain/probe-dir.ts";
import { ProbeStanding } from "../../domain/probe-standing.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { run } from "../common/runner.ts";
import { mainTool } from "./main-commands.ts";

type Ledger = Awaited<ReturnType<Persistence["read"]>>;
type ReviewRecord = Awaited<ReturnType<Persistence["readReview"]>>;
type Principles = Awaited<ReturnType<Persistence["readPrinciples"]>>;
type Rationales = Awaited<ReturnType<Persistence["readRationales"]>>;
type Definitions = Awaited<ReturnType<Persistence["readDefinitions"]>>;

const sampleRule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow exceptions.",
};
const emptyLedger: Ledger = { ruleGroup: "Failure Handling", verdicts: [] };
const pendingReview: ReviewRecord = {
	targetUrl: "/repo@a..b",
	posting: "pending",
};
const probesFile: ProbesFile = {
	workflow: ["Read rules"],
	acknowledgementRequest: "Ack",
	acknowledgementSentence:
		"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
	maxTimeSeconds: 300,
	probes: [
		{
			id: "Failure Handling",
			surface: "diff",
			tier: "fast",
			permissions: ["review-tool"],
			workflow: [],
			task: "Inspect",
		},
	],
};

const persistence: Persistence = {
	read: (): Promise<Ledger> => Promise.resolve(emptyLedger),
	write: (_path: URL, ledger: Ledger): Promise<Ledger> =>
		Promise.resolve(ledger),
	readReview: (): Promise<ReviewRecord> => Promise.resolve(pendingReview),
	writeReview: (_path: URL, record: ReviewRecord): Promise<ReviewRecord> =>
		Promise.resolve(record),
	readRules: (): Promise<Rules> => Promise.resolve({ rules: [sampleRule] }),
	readPrinciples: (): Promise<Principles> =>
		Promise.resolve({ principles: [] }),
	readRationales: (): Promise<Rationales> =>
		Promise.resolve({ rationales: [] }),
	readDefinitions: (): Promise<Definitions> =>
		Promise.resolve({ definitions: [] }),
	readProbes: (): Promise<ProbesFile> => Promise.resolve(probesFile),
};

const validated: ValidatedWorkdir = {
	probe: (): ProbeDir => ({
		ledger: (): ReturnType<ProbeDir["ledger"]> => ({
			acknowledged: (): Effect.Effect<void> => Effect.void,
			read: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
			init: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
			report: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
			verdicts: (): Effect.Effect<readonly Verdict[]> => Effect.succeed([]),
			standing: (remaining: readonly Rule[], total: number, maxTime: number) =>
				Effect.succeed(ProbeStanding.of(remaining, [0, total], maxTime)),
		}),
		assign: (verdict: Verdict): Effect.Effect<Verdict, NotAssigned> =>
			Effect.succeed(verdict),
		instructions: (): Instructions => Instructions.of([[], "", [], ""]),
		launch: (
			_probes: ProbesFile,
			factory: AgentsFactory,
		): Effect.Effect<SubAgent, NotStarted> =>
			factory.spawn(
				"Failure Handling",
				DomainPermissions.of(["review-tool"]),
				DomainModel.from("fast"),
			),
	}),
	review: (): Effect.Effect<readonly [TargetUrl, "pending"]> =>
		Effect.succeed([TargetUrl.of("/repo@a..b"), "pending"] as const),
	saveTarget: (target: TargetUrl): Effect.Effect<TargetUrl, WorkdirFailed> =>
		Effect.succeed(target),
	recordPosting: (
		posting: "pending" | "posted" | "failed",
	): Effect.Effect<"pending" | "posted" | "failed"> => Effect.succeed(posting),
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
	> => Effect.succeed(["/work/s", validated] as const),
};
const agents: AgentsFactory = {
	spawn: (probe: Probe): Effect.Effect<SubAgent, NotStarted> =>
		Effect.succeed({
			terminate: (): Effect.Effect<Probe> => Effect.succeed(probe),
		}),
};
const workdirOf = (): Workdir => ({
	ensure: (): Effect.Effect<ValidatedWorkdir, WorkdirFailed> =>
		Effect.succeed(validated),
	open: (): Effect.Effect<ValidatedWorkdir> => Effect.succeed(validated),
});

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
			workdirOf,
			persistence,
			agentsOf: () => agents,
		}),
	);
	const help = await Effect.runPromise(run(commands, ["-h"]));
	const prepared = await Effect.runPromise(
		run(commands, [
			"prepare",
			`{"url":"/repo@a..b","workdir":"${dir}","spawn":${spawnSpec}}`,
		]),
	);
	const standing = await Effect.runPromise(run(commands, ["status", dir]));

	assert.deepEqual(
		[
			help.exitCode,
			help.line.includes('"prepare":'),
			prepared.exitCode,
			prepared.line.includes(sampleRule.id),
			standing.exitCode,
			standing.line.includes(sampleRule.id),
		],
		[0, true, 0, true, 0, true],
	);
});
