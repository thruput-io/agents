import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { HostError, NotValid, UnknownFormat } from "../../domain/errors.ts";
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
import type { ProbesFile } from "../../generated/domain/domain.g.ts";
import { ProgressController } from "./progress-controller.ts";

const workDir = Effect.runSync(DirectoryPath.from("/work/session"));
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

const ackedLedger = (): Ledger =>
	Ledger.prepared(TargetUrlValue.of("/repo@a..b")).acknowledge(
		"Failure Handling",
		1,
	);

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
		ctrl.report(["Failure Handling", session], verdictA),
	);
	const end = await Effect.runPromise(
		ctrl.report(["Failure Handling", session], verdictB),
	);
	assert.deepEqual(
		[
			mid.remaining(),
			end.remaining(),
			terminated,
			saved.at(-1)?.posting(),
			posted,
		],
		[
			[ruleB],
			[],
			["Failure Handling"],
			Posting.from("posted"),
			[[verdictA, verdictB]],
		],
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
		partial.report(["Failure Handling", session], verdictA),
	);
	assert.deepEqual(
		[terminated, saved.at(-1)?.posting()],
		[["Failure Handling"], Posting.from("pending")],
	);
});

it("report does not re-post or overwrite posted state when already posted", async () => {
	const saved: Ledger[] = [ackedLedger().posted()];
	const terminated: Probe[] = [];
	const posted: (readonly Verdict[])[] = [];
	const ctrl = makeController([ruleA], recordPost(posted), [saved, terminated]);
	await Effect.runPromise(ctrl.report(["Failure Handling", session], verdictA));
	assert.deepEqual(
		[posted, saved.at(-1)?.posting(), terminated],
		[[], Posting.from("posted"), ["Failure Handling"]],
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
		failing.report(["Failure Handling", session], verdictA),
	);
	assert.deepEqual(
		[end.remaining(), terminated, saved.at(-1)?.posting()],
		[[], ["Failure Handling"], Posting.from("failed")],
	);
});
