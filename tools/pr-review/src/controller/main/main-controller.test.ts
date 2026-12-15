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
	AgentsFactory,
	ChangeUnpacker,
	Host,
	NotReviewable,
	PackagedChange,
	Probe,
	Rule,
	SubAgent,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { ModelMapping } from "../../domain/model-mapping.ts";
import { PermissionMapping } from "../../domain/permission-mapping.ts";
import { SpawnTemplate } from "../../domain/spawn-template.ts";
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

const stubFor = (verdicts: readonly Verdict[]): LedgerStub => ({
	acknowledged: Effect.void,
	read: Effect.succeed(emptyLedger),
	init: Effect.succeed(emptyLedger),
	assign: Effect.succeed(cleanVerdict),
	report: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
	verdicts,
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

const subOf = (probe: Probe): SubAgent => ({
	terminate: (): Effect.Effect<Probe> => Effect.succeed(probe),
});

const silentAgents: AgentsFactory = {
	spawn: (probe: Probe): Effect.Effect<SubAgent, NotStarted> =>
		Effect.succeed(subOf(probe)),
};

const controllerOf = (
	host: Host,
	workdirOf: () => Workdir,
	agents: AgentsFactory,
): MainController =>
	MainController.over({
		host,
		unpacker,
		workdirOf,
		persistence: stubPersistence([sampleRule]),
		agentsOf: () => agents,
	});

const sampleSpawn = SpawnTemplate.of(
	["agent", ["-p", "<model>", "<permission>"], {}],
	ModelMapping.of("sonnet", "opus"),
	PermissionMapping.of({ reviewTool: [], repoRead: [], web: [] }),
);

it("prepare unpacks, spawns probes, and returns session and rules", async () => {
	const spawned: Probe[] = [];
	const url = TargetUrl.of("/repo@main..head");
	const agents: AgentsFactory = {
		spawn: (probe: Probe): Effect.Effect<SubAgent, NotStarted> =>
			Effect.sync((): SubAgent => {
				spawned.push(probe);
				return subOf(probe);
			}),
	};

	const result = await Effect.runPromise(
		controllerOf(okHost(url), workdirForStub(stubFor([])), agents).prepare(
			url,
			"/work",
			sampleSpawn,
		),
	);

	assert.deepEqual(
		[result, spawned],
		[["/work/session-1", [sampleRule]], ["Failure Handling"]],
	);
});

const prepareFailureOf = (
	host: Host,
	agents: AgentsFactory,
	url: TargetUrl,
): Promise<NotReviewable | NotStarted | WorkdirFailed> =>
	Effect.runPromise(
		Effect.flip(
			controllerOf(host, workdirForStub(stubFor([])), agents).prepare(
				url,
				"/w",
				sampleSpawn,
			),
		),
	);

it("prepare propagates host and agent failures", async () => {
	const url = TargetUrl.of("bad");
	const failingHost: Host = {
		...okHost(url),
		canHandle: (): Effect.Effect<TargetUrl, UnknownFormat> =>
			Effect.fail(UnknownFormat),
	};
	const failingAgents: AgentsFactory = {
		spawn: (): Effect.Effect<SubAgent, NotStarted> => Effect.fail(NotStarted),
	};

	const [hostErr, agentErr] = await Promise.all([
		prepareFailureOf(failingHost, failingAgents, url),
		prepareFailureOf(okHost(url), failingAgents, url),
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
		controllerOf(okHost(url), workdirForStub(stubFor([])), silentAgents).status(
			"/w/s",
		),
	);
	const done = await Effect.runPromise(
		controllerOf(
			okHost(url),
			workdirForStub(stubFor([cleanVerdict])),
			silentAgents,
		).status("/w/s"),
	);
	const err = await Effect.runPromise(
		Effect.flip(controllerOf(okHost(url), broken, silentAgents).status("/w/s")),
	);

	assert.deepEqual(
		[open, done, err],
		[["/w/s", [sampleRule]], ["/w/s", []], WorkdirFailed],
	);
});
