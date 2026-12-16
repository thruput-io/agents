import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { HostError } from "../../domain/errors.ts";
import type {
	Host,
	Posting,
	Probe,
	Rule,
	SubAgent,
	Verdict,
} from "../../domain/index.ts";
import {
	PostingFailed,
	PostingPending,
	PostingPosted,
} from "../../domain/posting.ts";
import {
	hostPosting,
	pagesAllowing,
	recordingHost,
} from "../common/ports-stand-in.test-support.ts";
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
	ports: readonly [SubAgentLookup, Host, Posting[]],
): ProgressController =>
	ProgressController.over({
		workdirOf: workdirForStub(
			stub,
			PostingPending,
			(state: Posting): Posting => {
				ports[2].push(state);
				return state;
			},
		),
		pagesOf: pagesAllowing(),
		persistence: stubPersistence(rules),
		subAgentOf: ports[0],
		host: ports[1],
	});

it("report terminates probe, posts to host, and records posted state on the final verdict", async () => {
	const terminated: Probe[] = [];
	const posted: (readonly Verdict[])[] = [];
	const states: Posting[] = [];
	const ports: readonly [SubAgentLookup, Host, Posting[]] = [
		recordingSubAgents(terminated),
		recordingHost(posted),
		states,
	];
	const mid = await Effect.runPromise(
		makeController(
			{ ...stubWith([verdictA]), assign: Effect.succeed(verdictA) },
			[ruleA, ruleB],
			ports,
		).report(["Failure Handling", "/w"], verdictA),
	);
	const end = await Effect.runPromise(
		makeController(
			stubWith([verdictA, verdictB]),
			[ruleA, ruleB],
			ports,
		).report(["Failure Handling", "/w"], verdictB),
	);
	assert.deepEqual(
		[mid.remaining(), mid.completed(), end.remaining(), terminated, states],
		[[ruleB], 1, [], ["Failure Handling"], [PostingPosted]],
	);
	assert.deepEqual(posted, [[verdictA, verdictB]]);
});

it("report records failed posting state and terminates probe when host postReport fails", async () => {
	const terminated: Probe[] = [];
	const states: Posting[] = [];
	const failing = makeController(
		{ ...stubWith([verdictA]), assign: Effect.succeed(verdictA) },
		[ruleA],
		[
			recordingSubAgents(terminated),
			hostPosting(() => Effect.fail(HostError)),
			states,
		],
	);

	const standing = await Effect.runPromise(
		failing.report(["Failure Handling", "/w"], verdictA),
	);

	assert.deepEqual(
		[standing.remaining(), terminated, states],
		[[], ["Failure Handling"], [PostingFailed]],
	);
});
