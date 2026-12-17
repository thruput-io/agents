import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { HostError, NotValid, UnknownFormat } from "../../domain/errors.ts";
import {
	probesFileWith,
	testWorkDir as workDir,
} from "../../domain/governance.test-support.ts";
import { Governance } from "../../domain/governance.ts";
import type {
	Host,
	Probe,
	Rule,
	SubAgent,
	TargetUrl,
	Verdict,
} from "../../domain/index.ts";
import { Ledger } from "../../domain/ledger.ts";
import { Posting } from "../../domain/posting.ts";
import { ProbeCatalog } from "../../domain/probes.ts";
import { Session } from "../../domain/session.ts";
import { Surface } from "../../domain/surface.ts";
import { TargetUrl as TargetUrlValue } from "../../domain/target-url.ts";
import { VerdictState } from "../../domain/verdict.ts";
import { ProgressController } from "./progress-controller.ts";

const rule = (id: Rule["id"], group: Rule["group"]): Rule => ({
	id,
	marker: "MUST",
	group,
	parent: "Fail fast",
	body: "Rule.",
});
const ruleA = rule("No silent catch", "Failure Handling");
const ruleB = rule("No default on failure", "Failure Handling");
const otherRule = rule("Stated purpose", "Purpose");
const verdictA: Verdict = { ruleId: ruleA.id, type: "clean" };
const verdictB: Verdict = { ruleId: ruleB.id, type: "clean" };
const stateA = VerdictState.clean(verdictA);
const stateB = VerdictState.clean(verdictB);
const probesFile = probesFileWith();

const ackedLedger = (): Ledger =>
	Ledger.prepared(TargetUrlValue.of("/repo@a..b"));

const makeController = (
	rules: readonly Rule[],
	postReport: Host["postReport"],
	[saved, terminated]: readonly [Ledger[], Probe[]],
): ProgressController =>
	ProgressController.over({
		ledgers: {
			read: (): Effect.Effect<Ledger, NotValid> =>
				Effect.fromNullishOr(saved.at(-1)).pipe(
					Effect.mapError(() => NotValid),
				),
			write: (_session: Session, next: Ledger): Effect.Effect<Ledger> =>
				Effect.sync(() => {
					saved.push(next);
					return next;
				}),
		},
		surfaces: {
			read: (): Effect.Effect<Surface, NotValid> =>
				Effect.succeed(Surface.of([])),
			write: (): Effect.Effect<Session, HostError> => Effect.fail(HostError),
		},
		governance: Governance.of(
			{ rules: [...rules] },
			ProbeCatalog.from(probesFile),
			rules,
		),
		host: {
			getChange: () => Effect.fail(UnknownFormat),
			postReport,
		},
		subAgentOf: (probe: Probe): SubAgent => ({
			terminate: (): Effect.Effect<Probe> =>
				Effect.sync((): Probe => {
					terminated.push(probe);
					return probe;
				}),
			acknowledge: (): Effect.Effect<void> => Effect.void,
		}),
	});

const recordPost =
	(posted: (readonly Verdict[])[]) =>
	(_u: TargetUrl, v: readonly Verdict[]): Effect.Effect<readonly Verdict[]> =>
		Effect.sync((): readonly Verdict[] => {
			posted.push(v);
			return v;
		});

const session = Session.of(workDir, TargetUrlValue.of("/r@a..b"));

it("report terminates probe, posts verdicts, and marks ledger posted on final verdict", async () => {
	const saved: Ledger[] = [ackedLedger()];
	const terminated: Probe[] = [];
	const posted: (readonly Verdict[])[] = [];
	const ctrl = makeController([ruleA, ruleB], recordPost(posted), [
		saved,
		terminated,
	]);
	const mid = await Effect.runPromise(
		ctrl.report(["Failure Handling", session], stateA),
	);
	const end = await Effect.runPromise(
		ctrl.report(["Failure Handling", session], stateB),
	);
	assert.deepEqual(
		[
			mid.remaining(),
			end.remaining(),
			terminated,
			saved.at(-1)?.posting(),
			posted,
		],
		[[ruleB], [], ["Failure Handling"], Posting.posted, [[verdictA, verdictB]]],
	);
});

it("report skips posting when another probe remains", async () => {
	const saved: Ledger[] = [ackedLedger()];
	const terminated: Probe[] = [];
	const partial = makeController(
		[ruleA, otherRule],
		(_u: TargetUrl, v: readonly Verdict[]) => Effect.succeed(v),
		[saved, terminated],
	);
	await Effect.runPromise(
		partial.report(["Failure Handling", session], stateA),
	);
	assert.deepEqual(
		[terminated, saved.at(-1)?.posting()],
		[["Failure Handling"], Posting.pending],
	);
});

it("report does not re-post or overwrite posted state when already posted", async () => {
	const saved: Ledger[] = [ackedLedger().posted()];
	const terminated: Probe[] = [];
	const posted: (readonly Verdict[])[] = [];
	const ctrl = makeController([ruleA], recordPost(posted), [saved, terminated]);
	await Effect.runPromise(ctrl.report(["Failure Handling", session], stateA));
	assert.deepEqual(
		[posted, saved.at(-1)?.posting(), terminated],
		[[], Posting.posted, ["Failure Handling"]],
	);
});

it("report marks ledger failed when host.postReport fails with HostError", async () => {
	const saved: Ledger[] = [ackedLedger()];
	const terminated: Probe[] = [];
	const failing = makeController([ruleA], () => Effect.fail(HostError), [
		saved,
		terminated,
	]);
	const end = await Effect.runPromise(
		failing.report(["Failure Handling", session], stateA),
	);
	assert.deepEqual(
		[end.remaining(), terminated, saved.at(-1)?.posting()],
		[[], ["Failure Handling"], Posting.failed],
	);
});
