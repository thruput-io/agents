import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import {
	type HostError,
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
	PostingState,
	Probe,
	Rule,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import {
	emptyLedger,
	type Ledger,
	type LedgerStub,
	stubPersistence,
	validatedWorkdirFor,
	workdirForStub,
} from "../common/stand-in.test-support.ts";
import { MainController } from "./main-controller.ts";

const sampleRule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow [[Exception]]s.",
};

const cleanVerdict: Verdict = { ruleId: sampleRule.id, type: "clean" };

const savedPostings: PostingState[] = [];

const stubFor = (
	verdicts: readonly Verdict[],
	posting: PostingState = "pending",
): LedgerStub => ({
	acknowledged: Effect.void,
	read: Effect.succeed(emptyLedger),
	init: Effect.succeed(emptyLedger),
	assign: Effect.succeed(cleanVerdict),
	report: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
	verdicts,
	posting,
	onSave: (state: PostingState): void => {
		savedPostings.push(state);
	},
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
	> =>
		Effect.succeed([
			"/work/session-1",
			validatedWorkdirFor(stubFor([])),
		] as const),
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
	MainController.over({
		host,
		unpacker,
		workdirOf,
		persistence: stubPersistence([sampleRule]),
		agent,
	});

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
		controllerOf(okHost(url), workdirForStub(stubFor([])), agent).prepare(
			url,
			"/work",
		),
	);

	assert.deepEqual(
		[result, spawned],
		[["/work/session-1", [sampleRule]], ["Failure Handling"]],
	);
});

const prepareFailureOf = (
	host: Host,
	agent: Agent,
	url: TargetUrl,
): Promise<NotReviewable | NotStarted | WorkdirFailed> =>
	Effect.runPromise(
		Effect.flip(
			controllerOf(host, workdirForStub(stubFor([])), agent).prepare(url, "/w"),
		),
	);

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

	const [hostErr, agentErr] = await Promise.all([
		prepareFailureOf(failingHost, failingAgent, url),
		prepareFailureOf(okHost(url), failingAgent, url),
	]);

	assert.deepEqual([hostErr, agentErr], [UnknownFormat, NotStarted]);
});

it("status lists only unjudged rules and fails on broken workdir", async () => {
	const url = TargetUrl.of("/r@a..b");
	const broken = (): Workdir => ({
		ensure: (): Effect.Effect<ValidatedWorkdir, WorkdirFailed> =>
			Effect.fail(WorkdirFailed),
	});

	const open = await Effect.runPromise(
		controllerOf(okHost(url), workdirForStub(stubFor([])), silentAgent).status(
			"/w/s",
		),
	);
	const done = await Effect.runPromise(
		controllerOf(
			okHost(url),
			workdirForStub(stubFor([cleanVerdict], "posted")),
			silentAgent,
		).status("/w/s"),
	);
	const err = await Effect.runPromise(
		Effect.flip(controllerOf(okHost(url), broken, silentAgent).status("/w/s")),
	);

	assert.deepEqual(
		[open, done, err],
		[["/w/s", [sampleRule], "pending"], ["/w/s", [], "posted"], WorkdirFailed],
	);
});
