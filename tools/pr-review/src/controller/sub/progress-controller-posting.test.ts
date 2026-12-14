import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { HostError, type NotStarted } from "../../domain/errors.ts";
import type {
	Agent,
	Host,
	PostingState,
	Probe,
	Rule,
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

const recordingAgent = (terminated: Probe[]): Agent => ({
	spawn: (probe: Probe): Effect.Effect<Probe, NotStarted> =>
		Effect.succeed(probe),
	terminate: (probe: Probe): Effect.Effect<Probe> =>
		Effect.sync((): Probe => {
			terminated.push(probe);
			return probe;
		}),
});

const stubWith = (
	verdicts: readonly Verdict[],
	posting: PostingState,
	saved: PostingState[],
): LedgerStub => ({
	acknowledged: Effect.void,
	read: Effect.succeed(emptyLedger),
	init: Effect.succeed(emptyLedger),
	assign: Effect.succeed(verdictB),
	verdicts,
	posting,
	report: (): Effect.Effect<Ledger> =>
		Effect.succeed({ ruleGroup: "Failure Handling", verdicts: [...verdicts] }),
	onSave: (p: PostingState): void => {
		saved.push(p);
	},
});

const makeController = (
	stub: LedgerStub,
	rules: readonly Rule[],
	ports: readonly [Agent, Host],
): ProgressController =>
	ProgressController.over({
		workdirOf: workdirForStub(stub),
		pagesOf: pagesAllowing(),
		persistence: stubPersistence(rules),
		agent: ports[0],
		host: ports[1],
	});

it("report terminates probe and posts to host on the final verdict", async () => {
	const terminated: Probe[] = [];
	const saved: PostingState[] = [];
	const posted: (readonly Verdict[])[] = [];
	const ports: readonly [Agent, Host] = [
		recordingAgent(terminated),
		recordingHost(posted),
	];
	const partial = makeController(
		{
			...stubWith([verdictA], "pending", saved),
			assign: Effect.succeed(verdictA),
		},
		[ruleA, ruleB],
		ports,
	);
	const final = makeController(
		stubWith([verdictA, verdictB], "pending", saved),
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
		[mid, end, terminated, posted, saved],
		[[ruleB], [], ["Failure Handling"], [[verdictA, verdictB]], ["posted"]],
	);
});

it("report skips double-posting when posted and saves failed on host error", async () => {
	const saved: PostingState[] = [];
	const posted: (readonly Verdict[])[] = [];
	const alreadyPosted = makeController(
		stubWith([verdictA, verdictB], "posted", saved),
		[ruleA, ruleB],
		[recordingAgent([]), recordingHost(posted)],
	);
	const failing = makeController(
		{
			...stubWith([verdictA], "pending", saved),
			assign: Effect.succeed(verdictA),
		},
		[ruleA],
		[recordingAgent([]), hostPosting(() => Effect.fail(HostError))],
	);

	await Effect.runPromise(
		alreadyPosted.report(["Failure Handling", "/w"], verdictB),
	);
	const remaining = await Effect.runPromise(
		failing.report(["Failure Handling", "/w"], verdictA),
	);

	assert.deepEqual([posted, remaining, saved], [[], [], ["failed"]]);
});
