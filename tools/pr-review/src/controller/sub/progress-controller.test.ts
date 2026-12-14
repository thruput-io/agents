import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	NotAcknowledged,
	NotAssigned,
	type NotStarted,
} from "../../domain/errors.ts";
import type {
	Agent,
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
import { ProgressController } from "./progress-controller.ts";

type Ledger = Awaited<ReturnType<Persistence["read"]>>;
type Principles = Awaited<ReturnType<Persistence["readPrinciples"]>>;
type Rationales = Awaited<ReturnType<Persistence["readRationales"]>>;
type Definitions = Awaited<ReturnType<Persistence["readDefinitions"]>>;

const ruleA: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow exceptions.",
};
const ruleB: Rule = {
	id: "No default on failure",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never return defaults on failure.",
};
const verdictA: Verdict = { ruleId: ruleA.id, type: "clean" };
const verdictB: Verdict = { ruleId: ruleB.id, type: "clean" };
const emptyLedger: Ledger = { ruleGroup: "Failure Handling", verdicts: [] };
const probesFile: ProbesFile = {
	workflow: [],
	acknowledgementRequest: "Ack",
	acknowledgementSentence:
		"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
	probes: [],
};

const persistenceOf = (rules: readonly Rule[]): Persistence => ({
	read: (): Promise<Ledger> => Promise.resolve(emptyLedger),
	write: (_path: URL, ledger: Ledger): Promise<Ledger> =>
		Promise.resolve(ledger),
	readRules: (): Promise<Rules> => Promise.resolve({ rules: [...rules] }),
	readPrinciples: (): Promise<Principles> =>
		Promise.resolve({ principles: [] }),
	readRationales: (): Promise<Rationales> =>
		Promise.resolve({ rationales: [] }),
	readDefinitions: (): Promise<Definitions> =>
		Promise.resolve({ definitions: [] }),
	readProbes: (): Promise<ProbesFile> => Promise.resolve(probesFile),
});

interface LedgerStub {
	readonly acknowledged: Effect.Effect<void, NotAcknowledged>;
	readonly read: Effect.Effect<Ledger, NotAcknowledged>;
	readonly init: Effect.Effect<Ledger, NotAcknowledged>;
	readonly assign: Effect.Effect<Verdict, NotAssigned>;
	readonly report: (verdict: Verdict) => Effect.Effect<Ledger, NotAcknowledged>;
}

const baseStub: LedgerStub = {
	acknowledged: Effect.void,
	read: Effect.succeed(emptyLedger),
	init: Effect.succeed(emptyLedger),
	assign: Effect.succeed(verdictA),
	report: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
};

const workdirFor = (stub: LedgerStub): (() => Workdir) => {
	const dir: ProbeDir = {
		ledger: (): ReturnType<ProbeDir["ledger"]> => ({
			acknowledged: (): Effect.Effect<void, NotAcknowledged> =>
				stub.acknowledged,
			read: (): Effect.Effect<Ledger, NotAcknowledged> => stub.read,
			init: (): Effect.Effect<Ledger, NotAcknowledged> => stub.init,
			report: stub.report,
			verdicts: (): Effect.Effect<readonly Verdict[]> => Effect.succeed([]),
		}),
		assign: (): Effect.Effect<Verdict, NotAssigned> => stub.assign,
		instructions: (): Instructions => Instructions.of([[], "", [], ""]),
	};
	const validated: ValidatedWorkdir = { probe: (): ProbeDir => dir };
	return (): Workdir => ({
		ensure: (): Effect.Effect<ValidatedWorkdir> => Effect.succeed(validated),
	});
};

const recordingAgent = (terminated: Probe[]): Agent => ({
	spawn: (probe: Probe): Effect.Effect<Probe, NotStarted> =>
		Effect.succeed(probe),
	terminate: (probe: Probe): Effect.Effect<Probe> =>
		Effect.sync((): Probe => {
			terminated.push(probe);
			return probe;
		}),
});

it("ack initializes a missing ledger and returns remaining rules", async () => {
	const fresh = ProgressController.over(
		workdirFor({ ...baseStub, read: Effect.fail(NotAcknowledged) }),
		persistenceOf([ruleA, ruleB]),
		recordingAgent([]),
	);
	const existing = ProgressController.over(
		workdirFor({
			...baseStub,
			read: Effect.succeed({
				ruleGroup: "Failure Handling",
				verdicts: [verdictA],
			}),
		}),
		persistenceOf([ruleA, ruleB]),
		recordingAgent([]),
	);

	const first = await Effect.runPromise(fresh.ack(["Failure Handling", "/w"]));
	const second = await Effect.runPromise(
		existing.ack(["Failure Handling", "/w"]),
	);
	assert.deepEqual([first, second], [[ruleA, ruleB], [ruleB]]);
});

it("report rejects unacknowledged or unassigned verdicts", async () => {
	const unacked = ProgressController.over(
		workdirFor({ ...baseStub, acknowledged: Effect.fail(NotAcknowledged) }),
		persistenceOf([ruleA]),
		recordingAgent([]),
	);
	const wrongRule = ProgressController.over(
		workdirFor({ ...baseStub, assign: Effect.fail(NotAssigned) }),
		persistenceOf([ruleA]),
		recordingAgent([]),
	);

	const first = await Effect.runPromise(
		Effect.flip(unacked.report(["Failure Handling", "/w"], verdictA)),
	);
	const second = await Effect.runPromise(
		Effect.flip(wrongRule.report(["Failure Handling", "/w"], verdictA)),
	);
	assert.deepEqual([first, second], [NotAcknowledged, NotAssigned]);
});

it("report returns remaining rules and terminates the probe when finished", async () => {
	const terminated: Probe[] = [];
	const partial = ProgressController.over(
		workdirFor({
			...baseStub,
			report: (v: Verdict): Effect.Effect<Ledger> =>
				Effect.succeed({ ruleGroup: "Failure Handling", verdicts: [v] }),
		}),
		persistenceOf([ruleA, ruleB]),
		recordingAgent(terminated),
	);
	const final = ProgressController.over(
		workdirFor({
			...baseStub,
			assign: Effect.succeed(verdictB),
			report: (): Effect.Effect<Ledger> =>
				Effect.succeed({
					ruleGroup: "Failure Handling",
					verdicts: [verdictA, verdictB],
				}),
		}),
		persistenceOf([ruleA, ruleB]),
		recordingAgent(terminated),
	);

	const mid = await Effect.runPromise(
		partial.report(["Failure Handling", "/w"], verdictA),
	);
	const end = await Effect.runPromise(
		final.report(["Failure Handling", "/w"], verdictB),
	);
	assert.deepEqual([mid, end, terminated], [[ruleB], [], ["Failure Handling"]]);
});
