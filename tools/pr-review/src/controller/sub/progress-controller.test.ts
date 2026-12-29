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
	ReportRequest,
	Rule,
	SubAgent,
} from "../../domain/index.ts";
import { type Ledger, LedgerImpl } from "../../domain/ledger.ts";
import { Review } from "../../domain/review.ts";
import { RuleId } from "../../domain/rule-id.ts";
import { Session } from "../../domain/session.ts";
import { Surface } from "../../domain/surface.ts";
import { TargetUrl as TargetUrlValue } from "../../domain/target-url.ts";
import { Clean, Description, Violation } from "../../domain/verdict.ts";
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
			readProbe: (): Effect.Effect<Ledger, NotValid> => Effect.succeed(current),
			writeProbe: (_session: Session, next: Ledger): Effect.Effect<Ledger> =>
				Effect.sync(() => {
					current = next;
					return next;
				}),
			readAll: (): Effect.Effect<readonly Rule[], NotValid> =>
				Effect.succeed(current.unjudged()),
			readReview: (): Effect.Effect<Review, NotValid> =>
				Effect.succeed(Review.of(current.verdicts())),
		},
		surfaces: {
			read: (): Effect.Effect<Surface, NotValid> => Effect.succeed(surface),
			write: (): Effect.Effect<Session, HostError> => Effect.fail(HostError),
		},
		governance,
		host: {
			getChange: () => Effect.fail(UnknownFormat),
			postReport: (_session: Session, r: Review): Effect.Effect<Review> =>
				Effect.succeed(r),
			applyThreadOperation: () => Effect.fail(HostError),
		},
		subAgentOf: (probe: Probe): SubAgent => ({
			terminate: (): Effect.Effect<Probe> => Effect.succeed(probe),
			acknowledge: (): Effect.Effect<void> => Effect.void,
		}),
	});
};

it("ack acknowledges idempotently and returns standing", async () => {
	const session = Session.of(workDir, TargetUrlValue.of("/r@a..b"));
	const ctrl = controllerFor(LedgerImpl.of("Failure Handling"));
	const [firstLedger] = await Effect.runPromise(
		ctrl.ack(["Failure Handling", session]),
	);
	const [secondLedger, maxTime] = await Effect.runPromise(
		ctrl.ack(["Failure Handling", session]),
	);
	assert.deepEqual(
		[
			firstLedger.unjudged(),
			firstLedger.verdicts().length,
			secondLedger.unjudged().length,
			maxTime,
		],
		[[ruleA, ruleB], 0, 2, governance.probes().maxTimeSeconds()],
	);
});

it("report rejects unassigned verdicts", async () => {
	const session = Session.of(workDir, TargetUrlValue.of("/r@a..b"));
	const prepared = LedgerImpl.of("Failure Handling");
	const other: ReportRequest = (ledger: Ledger) =>
		ledger.report(Clean.of(RuleId.of("Stated purpose")));
	const failed = await Effect.runPromise(
		Effect.flip(
			controllerFor(prepared).report(["Failure Handling", session], other),
		),
	);
	assert.equal(failed, NotAssigned);
});

it("report rejects off-surface verdicts", async () => {
	const session = Session.of(workDir, TargetUrlValue.of("/r@a..b"));
	const prepared = LedgerImpl.of("Failure Handling");
	const offSurface: ReportRequest = (ledger: Ledger, surface: Surface) =>
		surface
			.anchor(Anchor.line({ file: "missing.ts", line: 99 }))
			.pipe(
				Effect.flatMap((anchor) =>
					ledger.report(
						Violation.of(RuleId.of(ruleA.id), anchor, Description.of("bad")),
					),
				),
			);
	const failed = await Effect.runPromise(
		Effect.flip(
			controllerFor(prepared).report(["Failure Handling", session], offSurface),
		),
	);
	assert.equal(failed, NotValid);
});

it("report terminates probe and posts review once all rules are judged", async () => {
	const session = Session.of(workDir, TargetUrlValue.of("/r@a..b"));
	const prepared = LedgerImpl.of("Failure Handling");
	const ctrl = controllerFor(prepared);
	const cleanA: ReportRequest = (ledger: Ledger) =>
		ledger.report(Clean.of(RuleId.of(ruleA.id)));
	const cleanB: ReportRequest = (ledger: Ledger) =>
		ledger.report(Clean.of(RuleId.of(ruleB.id)));

	const [afterA] = await Effect.runPromise(
		ctrl.report(["Failure Handling", session], cleanA),
	);
	const [afterB] = await Effect.runPromise(
		ctrl.report(["Failure Handling", session], cleanB),
	);

	assert.equal(afterA.unjudged().length, 1);
	assert.equal(afterB.unjudged().length, 0);
	assert.equal(afterB.verdicts().length, 2);
});
