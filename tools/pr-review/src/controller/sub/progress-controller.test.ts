import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Anchor } from "../../domain/anchor.ts";
import {
	HostError,
	NotAssigned,
	NotValid,
	UnknownFormat,
} from "../../domain/errors.ts";
import {
	governanceOf,
	failureRule as ruleA,
	testWorkDir as workDir,
} from "../../domain/governance.test-support.ts";
import type {
	Probe,
	Rule,
	SubAgent,
	TargetUrl,
	Verdict,
} from "../../domain/index.ts";
import { Ledger } from "../../domain/ledger.ts";
import { Session } from "../../domain/session.ts";
import { Surface } from "../../domain/surface.ts";
import { TargetUrl as TargetUrlValue } from "../../domain/target-url.ts";
import { VerdictState } from "../../domain/verdict.ts";
import { ProgressController } from "./progress-controller.ts";

const ruleB: Rule = {
	id: "No suppressed exit status",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never ignore exit codes.",
};
const governance = governanceOf([ruleA, ruleB]);

const controllerFor = (
	initial: Ledger,
	surface: Surface = Surface.of([]),
): ProgressController => {
	let current = initial;
	return ProgressController.over({
		ledgers: {
			read: (): Effect.Effect<Ledger, NotValid> => Effect.succeed(current),
			write: (_session: Session, next: Ledger): Effect.Effect<Ledger> =>
				Effect.sync(() => {
					current = next;
					return next;
				}),
		},
		surfaces: {
			read: (): Effect.Effect<Surface, NotValid> => Effect.succeed(surface),
			write: (): Effect.Effect<Session, HostError> => Effect.fail(HostError),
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
	const session = Session.of(workDir, TargetUrlValue.of("/r@a..b"));
	const ctrl = controllerFor(Ledger.prepared(TargetUrlValue.of("/r@a..b")));
	const first = await Effect.runPromise(
		ctrl.ack(["Failure Handling", session]),
	);
	const second = await Effect.runPromise(
		ctrl.ack(["Failure Handling", session]),
	);
	assert.deepEqual(
		[first.remaining(), first.completed(), second.total()],
		[[ruleA, ruleB], 0, 2],
	);
});

it("report rejects unassigned and off-surface verdicts", async () => {
	const session = Session.of(workDir, TargetUrlValue.of("/r@a..b"));
	const prepared = Ledger.prepared(TargetUrlValue.of("/r@a..b"));
	const other = VerdictState.clean({ ruleId: "Stated purpose", type: "clean" });
	const offSurface = VerdictState.violation(
		{
			ruleId: ruleA.id,
			type: "violation",
			anchor: { file: "missing.ts", line: 99 },
			description: "bad",
		},
		Anchor.line({ file: "missing.ts", line: 99 }),
	);
	const failed = await Promise.all([
		Effect.runPromise(
			Effect.flip(
				controllerFor(prepared).report(["Failure Handling", session], other),
			),
		),
		Effect.runPromise(
			Effect.flip(
				controllerFor(prepared).report(
					["Failure Handling", session],
					offSurface,
				),
			),
		),
	]);
	assert.deepEqual(failed, [NotAssigned, NotValid]);
});
