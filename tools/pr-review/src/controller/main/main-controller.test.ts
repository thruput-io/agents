import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { AgentsFactory } from "../../domain/agent.ts";
import { Archive } from "../../domain/archive.ts";
import { ContextSelection } from "../../domain/context-selection.ts";
import { DirectoryPath } from "../../domain/directory-path.ts";
import {
	HostError,
	NotStarted,
	NotValid,
	UnknownFormat,
} from "../../domain/errors.ts";
import { FullContext } from "../../domain/full-context.ts";
import {
	defaultProbe,
	probesFileWith,
	failureRule as sampleRule,
} from "../../domain/governance.test-support.ts";
import { Governance } from "../../domain/governance.ts";
import type {
	AgentsProvider,
	ChangePersistence,
	ContextPersistence,
	Host,
	Ledger,
	LedgerPersistence,
	Probe,
	SubAgent,
} from "../../domain/index.ts";
import { PackagedChange } from "../../domain/packaged-change.ts";
import { ProbeCatalog } from "../../domain/probes.ts";
import { Session } from "../../domain/session.ts";
import { Surface } from "../../domain/surface.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type { ChangedFilesManifestOutput } from "../../generated/domain/domain.g.ts";
import { MainController } from "./main-controller.ts";

const url = TargetUrl.of("https://github.com/org/repo/pull/7");
const workDir = Effect.runSync(DirectoryPath.from("/work"));
const sessionDir = Effect.runSync(DirectoryPath.from("/work/session-1"));
const probesFile = probesFileWith([
	defaultProbe,
	{
		id: "Reuse",
		surface: "repo",
		tier: "reasoning",
		permissions: ["review-tool", "repo-read"],
		workflow: ["Read repo"],
		task: "Inspect",
	},
]);
const governance = Governance.of(
	{ rules: [sampleRule] },
	ProbeCatalog.from(probesFile),
	[sampleRule],
);
const change = PackagedChange.of(
	url,
	Archive.of(new Uint8Array([1])),
	Archive.of(new Uint8Array([2])),
);
const okHost: Host = {
	getChange: () => Effect.succeed(change),
	postReport: () => Effect.fail(HostError),
};
const sampleSurface = Surface.of([
	{
		path: "src/a.ts",
		fragments: [{ kind: "context", lines: ["const a = 1;"] }],
	},
]);
const okSurfaces: ChangePersistence = {
	read: () => Effect.succeed(sampleSurface),
	write: () => Effect.succeed(Session.of(sessionDir, url)),
};
const okContexts: ContextPersistence = {
	read: () => Effect.succeed(FullContext.of({ files: [] })),
	write: () => Effect.succeed(FullContext.of({ files: [] })),
};
const okLedgers: LedgerPersistence = {
	readProbe: (): Effect.Effect<Ledger, NotValid> => Effect.fail(NotValid),
	writeProbe: (_session: Session, ledger: Ledger): Effect.Effect<Ledger> =>
		Effect.succeed(ledger),
	readAll: (): Effect.Effect<readonly (typeof sampleRule)[], NotValid> =>
		Effect.fail(NotValid),
	readReview: (): Effect.Effect<never, NotValid> => Effect.fail(NotValid),
};
const recordingAgents = (spawned: Probe[]): AgentsProvider => ({
	forSession: (): AgentsFactory => ({
		spawn: (probe: Probe): Effect.Effect<SubAgent, NotStarted> => {
			spawned.push(probe);
			return Effect.succeed({
				terminate: () => Effect.succeed(probe),
				acknowledge: () => Effect.void,
			});
		},
	}),
});
const failingAgents: AgentsProvider = {
	forSession: (): AgentsFactory => ({
		spawn: (): Effect.Effect<SubAgent, NotStarted> => Effect.fail(NotStarted),
	}),
};

it("prepare fetches change, writes checkout, and returns PreparedReview without spawning", async () => {
	const ctrl = MainController.over({
		host: okHost,
		changes: okSurfaces,
		contexts: okContexts,
		ledgers: okLedgers,
		governance,
		reconciler: { reconcile: () => Effect.void },
	});
	const prepared = await Effect.runPromise(
		ctrl.prepare(Session.of(workDir, url)),
	);
	const delivered: (readonly [Session, ChangedFilesManifestOutput])[] = [];
	prepared.deliverTo({
		acceptPrepared: (s: Session, c: ChangedFilesManifestOutput): void => {
			delivered.push([s, c]);
		},
	});

	assert.deepEqual(delivered, [
		[Session.of(sessionDir, url), { changedFiles: ["src/a.ts"] }],
	]);
});

it("prepare propagates failures from host.getChange, changes.write, and changes.read", async () => {
	const session = Session.of(workDir, url);
	const cases = [
		MainController.over({
			host: { ...okHost, getChange: () => Effect.fail(UnknownFormat) },
			changes: okSurfaces,
			contexts: okContexts,
			ledgers: okLedgers,
			governance,
			reconciler: { reconcile: () => Effect.void },
		}).prepare(session),
		MainController.over({
			host: okHost,
			changes: { ...okSurfaces, write: () => Effect.fail(HostError) },
			contexts: okContexts,
			ledgers: okLedgers,
			governance,
			reconciler: { reconcile: () => Effect.void },
		}).prepare(session),
		MainController.over({
			host: okHost,
			changes: { ...okSurfaces, read: () => Effect.fail(NotValid) },
			contexts: okContexts,
			ledgers: okLedgers,
			governance,
			reconciler: { reconcile: () => Effect.void },
		}).prepare(session),
	];
	const failed = await Promise.all(
		cases.map((effect) => Effect.runPromise(Effect.flip(effect))),
	);
	assert.deepEqual(failed, [UnknownFormat, HostError, NotValid]);
});

it("dispatch writes ContextSelection, spawns probes, and propagates failures", async () => {
	const spawned: Probe[] = [];
	const saved = Session.of(sessionDir, url);
	const sel = ContextSelection.of({ paths: ["src/caller.ts"] });
	const base = {
		host: okHost,
		changes: okSurfaces,
		contexts: okContexts,
		ledgers: okLedgers,
		governance,
		reconciler: { reconcile: (): Effect.Effect<void> => Effect.void },
	};
	const ok = await Effect.runPromise(
		MainController.over(base).dispatch(saved, sel, recordingAgents(spawned)),
	);
	const badCtx = await Effect.runPromise(
		Effect.flip(
			MainController.over({
				...base,
				contexts: { ...okContexts, write: () => Effect.fail(NotValid) },
			}).dispatch(saved, sel, recordingAgents([])),
		),
	);
	const badSpawn = await Effect.runPromise(
		Effect.flip(MainController.over(base).dispatch(saved, sel, failingAgents)),
	);

	assert.deepEqual(
		[ok, spawned, badCtx, badSpawn],
		[saved, ["Failure Handling", "Reuse"], NotValid, NotStarted],
	);
});
