import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	NotAcknowledged,
	NotAssigned,
	type NotStarted,
	NotValid,
} from "../../domain/errors.ts";
import type {
	Agent,
	Pages,
	PostingState,
	Probe,
	Rule,
	Verdict,
} from "../../domain/index.ts";
import {
	emptyLedger,
	type Ledger,
	type LedgerStub,
	pagesAllowing,
	recordingHost,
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

const savedPostings: PostingState[] = [];

const baseStub: LedgerStub = {
	acknowledged: Effect.void,
	read: Effect.succeed(emptyLedger),
	init: Effect.succeed(emptyLedger),
	assign: Effect.succeed(verdictA),
	report: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
	verdicts: [],
	posting: "pending",
	onSave: (state: PostingState): void => {
		savedPostings.push(state);
	},
};

const silentAgent: Agent = {
	spawn: (probe: Probe): Effect.Effect<Probe, NotStarted> =>
		Effect.succeed(probe),
	terminate: (probe: Probe): Effect.Effect<Probe> => Effect.succeed(probe),
};

const controllerOf = (
	stub: LedgerStub,
	rules: readonly Rule[],
	pagesOf: () => Pages = pagesAllowing(),
): ProgressController =>
	ProgressController.over({
		workdirOf: workdirForStub(stub),
		pagesOf,
		persistence: stubPersistence(rules),
		agent: silentAgent,
		host: recordingHost([]),
	});

it("ack initializes a missing ledger and returns remaining rules", async () => {
	const fresh = controllerOf(
		{ ...baseStub, read: Effect.fail(NotAcknowledged) },
		[ruleA, ruleB],
	);
	const existing = controllerOf(
		{
			...baseStub,
			read: Effect.succeed({
				ruleGroup: "Failure Handling",
				verdicts: [verdictA],
			}),
		},
		[ruleA, ruleB],
	);

	const first = await Effect.runPromise(fresh.ack(["Failure Handling", "/w"]));
	const second = await Effect.runPromise(
		existing.ack(["Failure Handling", "/w"]),
	);

	assert.deepEqual([first, second], [[ruleA, ruleB], [ruleB]]);
});

it("report rejects unacknowledged or unassigned verdicts", async () => {
	const unacked = controllerOf(
		{ ...baseStub, acknowledged: Effect.fail(NotAcknowledged) },
		[ruleA],
	);
	const wrongRule = controllerOf(
		{ ...baseStub, assign: Effect.fail(NotAssigned) },
		[ruleA],
	);

	const first = await Effect.runPromise(
		Effect.flip(unacked.report(["Failure Handling", "/w"], verdictA)),
	);
	const second = await Effect.runPromise(
		Effect.flip(wrongRule.report(["Failure Handling", "/w"], verdictA)),
	);

	assert.deepEqual([first, second], [NotAcknowledged, NotAssigned]);
});

it("report rejects violations anchored outside the surface with NotValid", async () => {
	const offSurface = controllerOf(
		baseStub,
		[ruleA],
		pagesAllowing(() => Effect.fail(NotValid)),
	);
	const violation: Verdict = {
		ruleId: ruleA.id,
		type: "violation",
		description: "Reported on context line",
		anchor: { file: "src/a.cs", line: 1 },
	};

	const error = await Effect.runPromise(
		Effect.flip(offSurface.report(["Failure Handling", "/w"], violation)),
	);

	assert.equal(error, NotValid);
});
