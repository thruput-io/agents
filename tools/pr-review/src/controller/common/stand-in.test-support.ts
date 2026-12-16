import { Effect } from "effect";
import { DomainModel } from "../../domain/domain-model.ts";
import { DomainPermissions } from "../../domain/domain-permissions.ts";
import {
	NoPage,
	type NotAcknowledged,
	type NotAssigned,
	type NotValid,
	UnknownFormat,
	type WorkdirFailed,
} from "../../domain/errors.ts";
import type {
	AgentsFactory,
	Host,
	NotReviewable,
	NotStarted,
	PackagedChange,
	PageStanding,
	Pages,
	Persistence,
	ProbesFile,
	Rule,
	Rules,
	SubAgent,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { Instructions } from "../../domain/instructions.ts";
import type { ProbeDir } from "../../domain/probe-dir.ts";
import { ProbeStanding } from "../../domain/probe-standing.ts";
import type { Surface } from "../../domain/surface.ts";
import { TargetUrl } from "../../domain/target-url.ts";

type Ledger = Awaited<ReturnType<Persistence["read"]>>;
type ReviewRecord = Awaited<ReturnType<Persistence["readReview"]>>;
type Principles = Awaited<ReturnType<Persistence["readPrinciples"]>>;
type Rationales = Awaited<ReturnType<Persistence["readRationales"]>>;
type Definitions = Awaited<ReturnType<Persistence["readDefinitions"]>>;

const ackSentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";

const emptyLedger: Ledger = { ruleGroup: "Failure Handling", verdicts: [] };

const sampleTarget = TargetUrl.of("/repo@main..head");

const pendingReview: ReviewRecord = {
	targetUrl: sampleTarget.address(),
};

const defaultProbes = (): ProbesFile => ({
	workflow: ["Read rules"],
	acknowledgementRequest: "Ack me",
	acknowledgementSentence: ackSentence,
	maxTimeSeconds: 300,
	graceSeconds: 30,
	ackTimeoutSeconds: 45,
	maxRetries: 2,
	probes: [
		{
			id: "Failure Handling",
			surface: "diff",
			tier: "fast",
			permissions: ["review-tool"],
			workflow: ["Check catch"],
			task: "Inspect errors",
		},
	],
});

const stubPersistence = (rules: readonly Rule[]): Persistence => ({
	read: (): Promise<Ledger> => Promise.resolve(emptyLedger),
	write: (_path: URL, ledger: Ledger): Promise<Ledger> =>
		Promise.resolve(ledger),
	readReview: (): Promise<ReviewRecord> => Promise.resolve(pendingReview),
	writeReview: (_path: URL, record: ReviewRecord): Promise<ReviewRecord> =>
		Promise.resolve(record),
	readRules: (): Promise<Rules> => Promise.resolve({ rules: [...rules] }),
	readPrinciples: (): Promise<Principles> =>
		Promise.resolve({ principles: [] }),
	readRationales: (): Promise<Rationales> =>
		Promise.resolve({ rationales: [] }),
	readDefinitions: (): Promise<Definitions> =>
		Promise.resolve({ definitions: [] }),
	readProbes: (): Promise<ProbesFile> => Promise.resolve(defaultProbes()),
});

interface LedgerStub {
	readonly acknowledged: Effect.Effect<void, NotAcknowledged>;
	readonly read: Effect.Effect<Ledger, NotAcknowledged>;
	readonly init: Effect.Effect<Ledger, NotAcknowledged>;
	readonly assign: Effect.Effect<Verdict, NotAssigned>;
	readonly report: (verdict: Verdict) => Effect.Effect<Ledger, NotAcknowledged>;
	readonly verdicts: readonly Verdict[];
}

const ledgerOpsFor = (stub: LedgerStub): ReturnType<ProbeDir["ledger"]> => ({
	acknowledged: (): Effect.Effect<void, NotAcknowledged> => stub.acknowledged,
	read: (): Effect.Effect<Ledger, NotAcknowledged> => stub.read,
	init: (): Effect.Effect<Ledger, NotAcknowledged> => stub.init,
	report: stub.report,
	verdicts: (): Effect.Effect<readonly Verdict[]> =>
		Effect.succeed(stub.verdicts),
	standing: (
		remaining: readonly Rule[],
		total: number,
		maxTimeSeconds: number,
	): Effect.Effect<ProbeStanding> =>
		Effect.succeed(
			ProbeStanding.of(
				remaining,
				[Math.max(0, total - remaining.length), total],
				maxTimeSeconds,
			),
		),
});

const validatedWorkdirFor = (stub: LedgerStub): ValidatedWorkdir => ({
	probe: (): ProbeDir => ({
		ledger: (): ReturnType<ProbeDir["ledger"]> => ledgerOpsFor(stub),
		assign: (): Effect.Effect<Verdict, NotAssigned> => stub.assign,
		instructions: (): Instructions => Instructions.of([[], "", [], ""]),
		launch: (
			_probes: ProbesFile,
			agents: AgentsFactory,
		): Effect.Effect<SubAgent, NotStarted> =>
			agents.spawn(
				"Failure Handling",
				DomainPermissions.of(["review-tool"]),
				DomainModel.from("fast"),
			),
	}),
	target: (): Effect.Effect<TargetUrl, WorkdirFailed> =>
		Effect.succeed(sampleTarget),
	saveTarget: (target: TargetUrl): Effect.Effect<TargetUrl, WorkdirFailed> =>
		Effect.succeed(target),
});

const workdirForStub =
	(stub: LedgerStub): (() => Workdir) =>
	(): Workdir => ({
		ensure: (): Effect.Effect<ValidatedWorkdir, WorkdirFailed> =>
			Effect.succeed(validatedWorkdirFor(stub)),
	});

const hostPosting = (postReport: Host["postReport"]): Host => ({
	canHandle: (): Effect.Effect<TargetUrl, UnknownFormat> =>
		Effect.fail(UnknownFormat),
	getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.fail(UnknownFormat),
	postReport,
});

const recordingHost = (posted: (readonly Verdict[])[]): Host =>
	hostPosting((_url: TargetUrl, verdicts: readonly Verdict[]) =>
		Effect.sync((): readonly Verdict[] => {
			posted.push(verdicts);
			return verdicts;
		}),
	);

const pagesAllowing =
	(
		onSurface: (verdict: Verdict) => Effect.Effect<Verdict, NotValid> = (
			verdict: Verdict,
		): Effect.Effect<Verdict, NotValid> => Effect.succeed(verdict),
	): (() => Pages) =>
	(): Pages => ({
		total: (): Effect.Effect<readonly [], NoPage> => Effect.fail(NoPage),
		at: (): Effect.Effect<Surface, NoPage> => Effect.fail(NoPage),
		viewAt: (): Effect.Effect<PageStanding, NoPage> => Effect.fail(NoPage),
		onSurface,
	});

export type { Ledger, LedgerStub };
export {
	emptyLedger,
	hostPosting,
	pagesAllowing,
	recordingHost,
	stubPersistence,
	validatedWorkdirFor,
	workdirForStub,
};
