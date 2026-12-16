import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { HostError } from "../../domain/errors.ts";
import type {
	Host,
	Probe,
	Rule,
	SubAgent,
	Verdict,
} from "../../domain/index.ts";
import {
	emptyLedger,
	hostPosting,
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
const verdictB: Verdict = { ruleId: ruleB.id, type: "clean" };

type SubAgentLookup = (probe: Probe) => SubAgent;

const recordingSubAgents =
	(terminated: Probe[]): SubAgentLookup =>
	(probe: Probe): SubAgent => ({
		terminate: (): Effect.Effect<Probe> =>
			Effect.sync((): Probe => {
				terminated.push(probe);
				return probe;
			}),
	});

const stubWith = (verdicts: readonly Verdict[]): LedgerStub => ({
	acknowledged: Effect.void,
	read: Effect.succeed(emptyLedger),
	init: Effect.succeed(emptyLedger),
	assign: Effect.succeed(verdictB),
	verdicts,
	report: (): Effect.Effect<Ledger> =>
		Effect.succeed({ ruleGroup: "Failure Handling", verdicts: [...verdicts] }),
});

const makeController = (
	stub: LedgerStub,
	rules: readonly Rule[],
	ports: readonly [SubAgentLookup, Host],
): ProgressController =>
	ProgressController.over({
		workdirOf: workdirForStub(stub),
		pagesOf: pagesAllowing(),
		persistence: stubPersistence(rules),
		subAgentOf: ports[0],
		host: ports[1],
	});

it("report terminates probe and posts to host on the final verdict", async () => {
	const terminated: Probe[] = [];
	const posted: (readonly Verdict[])[] = [];
	const ports: readonly [SubAgentLookup, Host] = [
		recordingSubAgents(terminated),
		recordingHost(posted),
	];
	const partial = makeController(
		{ ...stubWith([verdictA]), assign: Effect.succeed(verdictA) },
		[ruleA, ruleB],
		ports,
	);
	const final = makeController(
		stubWith([verdictA, verdictB]),
		[ruleA, ruleB],
		ports,
	);
	const mid = await Effect.runPromise(
		partial.report(["Failure Handling", "/w"], verdictA),
	);
	const end = await Effect.runPromise(
		final.report(["Failure Handling", "/w"], verdictB),
	);
	assert.deepEqual(
		[mid.remaining(), mid.completed(), end.remaining(), terminated, posted],
		[[ruleB], 1, [], ["Failure Handling"], [[verdictA, verdictB]]],
	);
});

it("report still terminates probe when host postReport fails", async () => {
	const terminated: Probe[] = [];
	const failing = makeController(
		{ ...stubWith([verdictA]), assign: Effect.succeed(verdictA) },
		[ruleA],
		[recordingSubAgents(terminated), hostPosting(() => Effect.fail(HostError))],
	);

	const standing = await Effect.runPromise(
		failing.report(["Failure Handling", "/w"], verdictA),
	);

	assert.deepEqual(
		[standing.remaining(), terminated],
		[[], ["Failure Handling"]],
	);
});
