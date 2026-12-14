import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	NotAcknowledged,
	NotAssigned,
	type NotStarted,
} from "../../domain/errors.ts";
import type { Agent, Probe, Rule, Verdict } from "../../domain/index.ts";
import {
	emptyLedger,
	type Ledger,
	type LedgerStub,
	stubPersistence,
	workdirForStub,
} from "../common/stand-in.test-support.ts";
import { ProgressController } from "./progress-controller.ts";

const ruleA: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow [[Exception]]s.",
};
const ruleB: Rule = {
	id: "No default on failure",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never return defaults on [[Exception]].",
};
const verdictA: Verdict = { ruleId: ruleA.id, type: "clean" };
const verdictB: Verdict = { ruleId: ruleB.id, type: "clean" };

const baseStub: LedgerStub = {
	acknowledged: Effect.void,
	read: Effect.succeed(emptyLedger),
	init: Effect.succeed(emptyLedger),
	assign: Effect.succeed(verdictA),
	report: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
	verdicts: [],
	posting: "pending",
	onSave: (): void => undefined,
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
		workdirForStub({ ...baseStub, read: Effect.fail(NotAcknowledged) }),
		stubPersistence([ruleA, ruleB]),
		recordingAgent([]),
	);
	const existing = ProgressController.over(
		workdirForStub({
			...baseStub,
			read: Effect.succeed({
				ruleGroup: "Failure Handling",
				verdicts: [verdictA],
			}),
		}),
		stubPersistence([ruleA, ruleB]),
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
		workdirForStub({ ...baseStub, acknowledged: Effect.fail(NotAcknowledged) }),
		stubPersistence([ruleA]),
		recordingAgent([]),
	);
	const wrongRule = ProgressController.over(
		workdirForStub({ ...baseStub, assign: Effect.fail(NotAssigned) }),
		stubPersistence([ruleA]),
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
		workdirForStub({
			...baseStub,
			report: (v: Verdict): Effect.Effect<Ledger> =>
				Effect.succeed({ ruleGroup: "Failure Handling", verdicts: [v] }),
		}),
		stubPersistence([ruleA, ruleB]),
		recordingAgent(terminated),
	);
	const final = ProgressController.over(
		workdirForStub({
			...baseStub,
			assign: Effect.succeed(verdictB),
			report: (): Effect.Effect<Ledger> =>
				Effect.succeed({
					ruleGroup: "Failure Handling",
					verdicts: [verdictA, verdictB],
				}),
		}),
		stubPersistence([ruleA, ruleB]),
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
