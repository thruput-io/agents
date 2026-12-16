import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid, UnknownFormat, WorkdirFailed } from "../../domain/errors.ts";
import type {
	AgentsFactory,
	ChangeUnpacker,
	Host,
	HostError,
	NotReviewable,
	NotStarted,
	PackagedChange,
	Probe,
	Rule,
	SubAgent,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { PostingFailed, PostingPending } from "../../domain/posting.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import {
	emptyLedger,
	type Ledger,
	type LedgerStub,
	stubPersistence,
	workdirForStub,
} from "../common/stand-in.test-support.ts";
import { MainController } from "./main-controller.ts";

const sampleRule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow exceptions.",
};

const cleanVerdict: Verdict = { ruleId: sampleRule.id, type: "clean" };

const stubFor = (verdicts: readonly Verdict[]): LedgerStub => ({
	acknowledged: Effect.void,
	read: Effect.succeed(emptyLedger),
	init: Effect.succeed(emptyLedger),
	assign: Effect.succeed(cleanVerdict),
	report: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
	verdicts,
});

const silentHost: Host = {
	canHandle: (): Effect.Effect<TargetUrl, UnknownFormat> =>
		Effect.fail(UnknownFormat),
	getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.fail(UnknownFormat),
	postReport: (
		_url: TargetUrl,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Verdict[], HostError> => Effect.succeed(verdicts),
};

const silentUnpacker: ChangeUnpacker = {
	unpack: (): Effect.Effect<
		readonly [string, ValidatedWorkdir],
		HostError | WorkdirFailed
	> => Effect.fail(WorkdirFailed),
};

const silentAgents: AgentsFactory = {
	spawn: (probe: Probe): Effect.Effect<SubAgent, NotStarted> =>
		Effect.succeed({
			terminate: (): Effect.Effect<Probe> => Effect.succeed(probe),
		}),
};

const brokenWorkdir = (): Workdir => ({
	ensure: (): Effect.Effect<ValidatedWorkdir, WorkdirFailed> =>
		Effect.fail(WorkdirFailed),
	open: (): Effect.Effect<ValidatedWorkdir, NotValid> => Effect.fail(NotValid),
});

const statusController = (workdirOf: () => Workdir): MainController =>
	MainController.over({
		host: silentHost,
		unpacker: silentUnpacker,
		workdirOf,
		persistence: stubPersistence([sampleRule]),
		agentsOf: (): AgentsFactory => silentAgents,
	});

it("status lists unjudged rules with real posting state and fails on missing session", async () => {
	const open = await Effect.runPromise(
		statusController(workdirForStub(stubFor([]))).status("/w/s"),
	);
	const done = await Effect.runPromise(
		statusController(
			workdirForStub(stubFor([cleanVerdict]), PostingFailed),
		).status("/w/s"),
	);
	const err = await Effect.runPromise(
		Effect.flip(statusController(brokenWorkdir).status("/w/s")),
	);

	assert.deepEqual(
		[open, done, err],
		[
			["/w/s", [sampleRule], PostingPending],
			["/w/s", [], PostingFailed],
			NotValid,
		],
	);
});
