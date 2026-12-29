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
	ThreadPersistence,
} from "../../domain/index.ts";
import { PackagedChange } from "../../domain/packaged-change.ts";
import { ProbeCatalog } from "../../domain/probes.ts";
import { ReviewThreads } from "../../domain/review-threads.ts";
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
const okThreads: ThreadPersistence = {
	read: () => Effect.succeed(ReviewThreads.empty()),
	write: () => Effect.succeed(ReviewThreads.empty()),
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
const basePorts: Parameters<typeof MainController.over>[0] = {
	host: okHost,
	changes: okSurfaces,
	contexts: okContexts,
	ledgers: okLedgers,
	threads: okThreads,
	governance,
	reconciler: { reconcile: (): Effect.Effect<void> => Effect.void },
};
const pendingThreads = ReviewThreads.of({
	threads: [
		{
			status: "open",
			id: "t-1",
			ruleId: "No silent catch",
			anchor: { file: "src/a.ts", line: 1 },
			revisit: "firstRevisit",
			comments: [{ author: "reviewer", body: "Catch" }],
		},
	],
});

it("prepare fetches change, writes checkout, and returns PreparedReview without spawning", async () => {
	const prepared = await Effect.runPromise(
		MainController.over(basePorts).prepare(Session.of(workDir, url)),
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
	const failed = await Promise.all(
		[
			MainController.over({
				...basePorts,
				host: { ...okHost, getChange: () => Effect.fail(UnknownFormat) },
			}).prepare(session),
			MainController.over({
				...basePorts,
				changes: { ...okSurfaces, write: () => Effect.fail(HostError) },
			}).prepare(session),
			MainController.over({
				...basePorts,
				changes: { ...okSurfaces, read: () => Effect.fail(NotValid) },
			}).prepare(session),
		].map((effect) => Effect.runPromise(Effect.flip(effect))),
	);

	assert.deepEqual(failed, [UnknownFormat, HostError, NotValid]);
});

it("dispatch rejects pending threads, writes ContextSelection, spawns probes, and propagates failures", async () => {
	const spawned: Probe[] = [];
	const saved = Session.of(sessionDir, url);
	const sel = ContextSelection.of({ paths: ["src/caller.ts"] });
	const ok = await Effect.runPromise(
		MainController.over(basePorts).dispatch(
			saved,
			sel,
			recordingAgents(spawned),
		),
	);
	const failures = await Promise.all(
		[
			MainController.over({
				...basePorts,
				threads: { ...okThreads, read: () => Effect.succeed(pendingThreads) },
			}).dispatch(saved, sel, recordingAgents([])),
			MainController.over({
				...basePorts,
				contexts: { ...okContexts, write: () => Effect.fail(NotValid) },
			}).dispatch(saved, sel, recordingAgents([])),
			MainController.over(basePorts).dispatch(saved, sel, failingAgents),
		].map((effect) => Effect.runPromise(Effect.flip(effect))),
	);

	assert.deepEqual(
		[ok, spawned, failures],
		[saved, ["Failure Handling", "Reuse"], [NotValid, NotValid, NotStarted]],
	);
});
