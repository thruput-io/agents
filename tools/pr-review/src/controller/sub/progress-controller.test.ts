import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../../domain/directory-path.ts";
import {
	NotAcknowledged,
	NotAssigned,
	NotValid,
	UnknownFormat,
	WorkdirFailed,
} from "../../domain/errors.ts";
import { Governance } from "../../domain/governance.ts";
import type {
	Probe,
	Rule,
	SubAgent,
	TargetUrl,
	Verdict,
} from "../../domain/index.ts";
import { Ledger } from "../../domain/ledger.ts";
import { ProbeCatalog } from "../../domain/probes.ts";
import { Surface } from "../../domain/surface.ts";
import { TargetUrl as TargetUrlValue } from "../../domain/target-url.ts";
import type { ProbesFile } from "../../generated/domain/domain.g.ts";
import { ProgressController } from "./progress-controller.ts";

const workDir = Effect.runSync(DirectoryPath.from("/work/session"));
const ruleA: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow exceptions.",
};
const ruleB: Rule = {
	id: "No suppressed exit status",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never ignore exit codes.",
};
const probesFile: ProbesFile = {
	workflow: ["Read"],
	acknowledgementRequest: "Ack",
	acknowledgementSentence:
		"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
	maxTimeSeconds: 300,
	probes: [
		{
			id: "Failure Handling",
			surface: "diff",
			tier: "fast",
			permissions: ["review-tool"],
			workflow: ["Check"],
			task: "Inspect",
		},
	],
};
const governance = Governance.of(
	{ rules: [ruleA, ruleB] },
	ProbeCatalog.from(probesFile),
	[ruleA, ruleB],
);

const controllerFor = (
	initial: Ledger,
	surface: Surface = Surface.of([]),
): ProgressController => {
	let current = initial;
	return ProgressController.over({
		ledgers: {
			read: (): Effect.Effect<Ledger, NotValid> => Effect.succeed(current),
			write: (_dir: DirectoryPath, next: Ledger): Effect.Effect<Ledger> =>
				Effect.sync(() => {
					current = next;
					return next;
				}),
		},
		surfaces: {
			read: (): Effect.Effect<Surface, NotValid> => Effect.succeed(surface),
			write: (): Effect.Effect<DirectoryPath, WorkdirFailed> =>
				Effect.fail(WorkdirFailed),
		},
		governance,
		host: {
			getChange: () => Effect.fail(UnknownFormat),
			postReport: (
				_u: TargetUrl,
				v: readonly Verdict[],
			): Effect.Effect<readonly Verdict[]> => Effect.succeed(v),
		},
		subAgentOf: (probe: Probe): SubAgent => ({
			terminate: (): Effect.Effect<Probe> => Effect.succeed(probe),
			acknowledge: (): Effect.Effect<void> => Effect.void,
		}),
	});
};

it("ack acknowledges idempotently and returns standing", async () => {
	const ctrl = controllerFor(Ledger.prepared(TargetUrlValue.of("/r@a..b")));
	const first = await Effect.runPromise(
		ctrl.ack(["Failure Handling", workDir]),
	);
	const second = await Effect.runPromise(
		ctrl.ack(["Failure Handling", workDir]),
	);
	assert.deepEqual(
		[first.remaining(), first.completed(), second.total()],
		[[ruleA, ruleB], 0, 2],
	);
});

it("report rejects unacknowledged, unassigned, and off-surface verdicts", async () => {
	const prepared = Ledger.prepared(TargetUrlValue.of("/r@a..b"));
	const acked = prepared.acknowledge("Failure Handling", 1);
	const cleanA: Verdict = { ruleId: ruleA.id, type: "clean" };
	const other: Verdict = { ruleId: "Stated purpose", type: "clean" };
	const offSurface: Verdict = {
		ruleId: ruleA.id,
		type: "violation",
		anchor: { file: "missing.ts", line: 99 },
		description: "bad",
	};
	const failed = await Promise.all([
		Effect.runPromise(
			Effect.flip(
				controllerFor(prepared).report(["Failure Handling", workDir], cleanA),
			),
		),
		Effect.runPromise(
			Effect.flip(
				controllerFor(acked).report(["Failure Handling", workDir], other),
			),
		),
		Effect.runPromise(
			Effect.flip(
				controllerFor(acked).report(["Failure Handling", workDir], offSurface),
			),
		),
	]);
	assert.deepEqual(failed, [NotAcknowledged, NotAssigned, NotValid]);
});
