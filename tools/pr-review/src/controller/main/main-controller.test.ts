import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import {
	type HostError,
	type NotAssigned,
	NotStarted,
	UnknownFormat,
	WorkdirFailed,
} from "../../domain/errors.ts";
import type {
	Agent,
	ChangeUnpacker,
	Host,
	NotReviewable,
	PackagedChange,
	Persistence,
	Probe,
	ProbesFile,
	Rule,
	Rules,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { Instructions } from "../../domain/instructions.ts";
import type { ProbeDir } from "../../domain/probe-dir.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { MainController } from "./main-controller.ts";

type Ledger = Awaited<ReturnType<Persistence["read"]>>;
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
const ackSentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";
const sampleProbes: ProbesFile = {
	workflow: ["Read rules"],
	acknowledgementRequest: "Ack me",
	acknowledgementSentence: ackSentence,
	probes: [
		{
			id: "Failure Handling",
			surface: "diff",
			permissions: ["review-tool"],
			workflow: ["Check catch"],
			task: "Inspect errors",
		},
	],
};

const persistence: Persistence = {
	read: (): Promise<Ledger> => Promise.resolve(emptyLedger),
	write: (_path: URL, ledger: Ledger): Promise<Ledger> =>
		Promise.resolve(ledger),
	readRules: (): Promise<Rules> => Promise.resolve({ rules: [sampleRule] }),
	readPrinciples: (): Promise<Principles> =>
		Promise.resolve({ principles: [] }),
	readRationales: (): Promise<Rationales> =>
		Promise.resolve({ rationales: [] }),
	readDefinitions: (): Promise<Definitions> =>
		Promise.resolve({ definitions: [] }),
	readProbes: (): Promise<ProbesFile> => Promise.resolve(sampleProbes),
};

const validatedWorkdirWith = (
	verdicts: readonly Verdict[],
): ValidatedWorkdir => ({
	probe: (): ProbeDir => ({
		ledger: (): ReturnType<ProbeDir["ledger"]> => ({
			acknowledged: (): Effect.Effect<void> => Effect.void,
			read: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
			init: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
			report: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
			verdicts: (): Effect.Effect<readonly Verdict[]> =>
				Effect.succeed(verdicts),
		}),
		assign: (verdict: Verdict): Effect.Effect<Verdict, NotAssigned> =>
			Effect.succeed(verdict),
		instructions: (): Instructions => Instructions.of([[], "", [], ""]),
	}),
});

const okWorkdir =
	(verdicts: readonly Verdict[]): (() => Workdir) =>
	(): Workdir => ({
		ensure: (): Effect.Effect<ValidatedWorkdir, WorkdirFailed> =>
			Effect.succeed(validatedWorkdirWith(verdicts)),
	});

const emptyArchive = Archive.of(new Uint8Array());
const okHost = (url: TargetUrl): Host => ({
	canHandle: (): Effect.Effect<TargetUrl, UnknownFormat> => Effect.succeed(url),
	getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.succeed({
			readArchives: (): Effect.Effect<
				readonly [TargetUrl, Archive, Archive],
				HostError
			> => Effect.succeed([url, emptyArchive, emptyArchive] as const),
		}),
	postReport: (
		_url: TargetUrl,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Verdict[], HostError> => Effect.succeed(verdicts),
});

const unpacker: ChangeUnpacker = {
	unpack: (): Effect.Effect<
		readonly [string, ValidatedWorkdir],
		HostError | WorkdirFailed
	> => Effect.succeed(["/work/session-1", validatedWorkdirWith([])] as const),
};
const silentAgent: Agent = {
	spawn: (probe: Probe): Effect.Effect<Probe, NotStarted> =>
		Effect.succeed(probe),
	terminate: (probe: Probe): Effect.Effect<Probe> => Effect.succeed(probe),
};
const controllerOf = (
	host: Host,
	workdirOf: () => Workdir,
	agent: Agent,
): MainController =>
	MainController.over({ host, unpacker, workdirOf, persistence, agent });

it("prepare unpacks, spawns probes, and returns session and rules", async () => {
	const spawned: Probe[] = [];
	const url = TargetUrl.of("/repo@main..head");
	const agent: Agent = {
		spawn: (probe: Probe): Effect.Effect<Probe, NotStarted> =>
			Effect.sync((): Probe => {
				spawned.push(probe);
				return probe;
			}),
		terminate: (probe: Probe): Effect.Effect<Probe> => Effect.succeed(probe),
	};
	const result = await Effect.runPromise(
		controllerOf(okHost(url), okWorkdir([]), agent).prepare(url, "/work"),
	);
	assert.deepEqual(
		[result, spawned],
		[["/work/session-1", [sampleRule]], ["Failure Handling"]],
	);
});

it("prepare propagates host and agent failures", async () => {
	const url = TargetUrl.of("bad");
	const failingHost: Host = {
		...okHost(url),
		canHandle: (): Effect.Effect<TargetUrl, UnknownFormat> =>
			Effect.fail(UnknownFormat),
	};
	const failingAgent: Agent = {
		...silentAgent,
		spawn: (): Effect.Effect<Probe, NotStarted> => Effect.fail(NotStarted),
	};
	const hostErr = await Effect.runPromise(
		Effect.flip(
			controllerOf(failingHost, okWorkdir([]), failingAgent).prepare(url, "/w"),
		),
	);
	const agentErr = await Effect.runPromise(
		Effect.flip(
			controllerOf(okHost(url), okWorkdir([]), failingAgent).prepare(url, "/w"),
		),
	);
	assert.deepEqual([hostErr, agentErr], [UnknownFormat, NotStarted]);
});

it("status lists only unjudged rules and fails on broken workdir", async () => {
	const url = TargetUrl.of("/r@a..b");
	const judged: Verdict = { ruleId: sampleRule.id, type: "clean" };
	const broken = (): Workdir => ({
		ensure: (): Effect.Effect<ValidatedWorkdir, WorkdirFailed> =>
			Effect.fail(WorkdirFailed),
	});
	const open = await Effect.runPromise(
		controllerOf(okHost(url), okWorkdir([]), silentAgent).status("/w/s"),
	);
	const done = await Effect.runPromise(
		controllerOf(okHost(url), okWorkdir([judged]), silentAgent).status("/w/s"),
	);
	const err = await Effect.runPromise(
		Effect.flip(controllerOf(okHost(url), broken, silentAgent).status("/w/s")),
	);
	assert.deepEqual(
		[open, done, err],
		[["/w/s", [sampleRule]], ["/w/s", []], WorkdirFailed],
	);
});
