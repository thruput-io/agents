import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test as it } from "node:test";
import { Effect } from "effect";
import { recordingHost } from "../../controller/common/stand-in.test-support.ts";
import { BriefingController } from "../../controller/sub/briefing-controller.ts";
import { PagingController } from "../../controller/sub/paging-controller.ts";
import { ProgressController } from "../../controller/sub/progress-controller.ts";
import { Anchor } from "../../domain/anchor.ts";
import {
	NoPage,
	type NotAssigned,
	type NotStarted,
} from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import type {
	Agent,
	Pages,
	Persistence,
	PostingState,
	Probe,
	ProbesFile,
	Rule,
	Rules,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { Instructions } from "../../domain/instructions.ts";
import { Page } from "../../domain/page.ts";
import { PageView } from "../../domain/page-view.ts";
import type { ProbeDir } from "../../domain/probe-dir.ts";
import { SurfaceHunk } from "../../domain/surface-hunk.ts";
import { SurfaceLine } from "../../domain/surface-line.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { run } from "../common/runner.ts";
import { probeUsage, subTool } from "./sub-commands.ts";

type Ledger = Awaited<ReturnType<Persistence["read"]>>;
type ReviewRecord = Awaited<ReturnType<Persistence["readReview"]>>;
type Principles = Awaited<ReturnType<Persistence["readPrinciples"]>>;
type Rationales = Awaited<ReturnType<Persistence["readRationales"]>>;
type Definitions = Awaited<ReturnType<Persistence["readDefinitions"]>>;

const sampleRule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow [[Exception]]s.",
};
const handle = Buffer.from("Failure Handling\n/work/s").toString("base64url");
const told = Instructions.of([
	["Step 1"],
	"Inspect errors",
	["rules <probe>"],
	"Ack",
]);
const step = Forward.create();
const hunk = SurfaceHunk.of([
	SurfaceLine.added(Anchor.of("src/a.ts:1"), "const x = 1;"),
]);
const pageView = PageView.of(Page.of("src/a.ts", [hunk]), [step], [step]);
const ackSentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";
const emptyLedger: Ledger = { ruleGroup: "Failure Handling", verdicts: [] };
const pendingReview: ReviewRecord = {
	targetUrl: "/r@a..b",
	posting: "pending",
};
const probesFile: ProbesFile = {
	workflow: ["Step 1"],
	acknowledgementRequest: "Ack",
	acknowledgementSentence: ackSentence,
	probes: [
		{
			id: "Failure Handling",
			surface: "diff",
			permissions: ["review-tool"],
			workflow: [],
			task: "Inspect errors",
		},
	],
};

const persistence: Persistence = {
	read: (): Promise<Ledger> => Promise.resolve(emptyLedger),
	write: (_path: URL, ledger: Ledger): Promise<Ledger> =>
		Promise.resolve(ledger),
	readReview: (): Promise<ReviewRecord> => Promise.resolve(pendingReview),
	writeReview: (_path: URL, record: ReviewRecord): Promise<ReviewRecord> =>
		Promise.resolve(record),
	readRules: (): Promise<Rules> => Promise.resolve({ rules: [sampleRule] }),
	readPrinciples: (): Promise<Principles> =>
		Promise.resolve({ principles: [] }),
	readRationales: (): Promise<Rationales> =>
		Promise.resolve({ rationales: [] }),
	readDefinitions: (): Promise<Definitions> =>
		Promise.resolve({
			definitions: [{ id: "Primitive", specification: "A scalar." }],
		}),
	readProbes: (): Promise<ProbesFile> => Promise.resolve(probesFile),
};

const validated: ValidatedWorkdir = {
	probe: (): ProbeDir => ({
		ledger: (): ReturnType<ProbeDir["ledger"]> => ({
			acknowledged: (): Effect.Effect<void> => Effect.void,
			read: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
			init: (): Effect.Effect<Ledger> => Effect.succeed(emptyLedger),
			report: (verdict: Verdict): Effect.Effect<Ledger> =>
				Effect.succeed({ ruleGroup: "Failure Handling", verdicts: [verdict] }),
			verdicts: (): Effect.Effect<readonly Verdict[]> => Effect.succeed([]),
		}),
		assign: (verdict: Verdict): Effect.Effect<Verdict, NotAssigned> =>
			Effect.succeed(verdict),
		instructions: (): Instructions => told,
	}),
	review: (): Effect.Effect<readonly [TargetUrl, PostingState]> =>
		Effect.succeed([TargetUrl.of("/r@a..b"), "pending"] as const),
	saveReview: (
		_target: TargetUrl,
		posting: PostingState,
	): Effect.Effect<PostingState> => Effect.succeed(posting),
};

const workdirOf = (): Workdir => ({
	ensure: (): Effect.Effect<ValidatedWorkdir> => Effect.succeed(validated),
});
const pagesOf = (): Pages => ({
	total: (): Effect.Effect<readonly Forward[], NoPage> =>
		Effect.succeed([step]),
	at: (): Effect.Effect<Page, NoPage> => Effect.fail(NoPage),
	viewAt: (): Effect.Effect<PageView, NoPage> => Effect.succeed(pageView),
});
const agent: Agent = {
	spawn: (probe: Probe): Effect.Effect<Probe, NotStarted> =>
		Effect.succeed(probe),
	terminate: (probe: Probe): Effect.Effect<Probe> => Effect.succeed(probe),
};
const host = recordingHost([]);
const commands = subTool(
	BriefingController.over(workdirOf, persistence, probeUsage),
	PagingController.over(workdirOf, pagesOf),
	ProgressController.over({ workdirOf, persistence, agent, host }),
);

it("subTool routes -h, instructions, rules, define, and page", async () => {
	const help = await Effect.runPromise(run(commands, ["-h"]));
	const instr = await Effect.runPromise(
		run(commands, ["instructions", handle]),
	);
	const rules = await Effect.runPromise(run(commands, ["rules", handle]));
	const def = await Effect.runPromise(
		run(commands, ["define", handle, "primitive"]),
	);
	const page = await Effect.runPromise(run(commands, ["page", handle, "1"]));

	assert.deepEqual(
		[
			probeUsage.length > 0,
			help.exitCode,
			instr.exitCode,
			rules.exitCode,
			def.exitCode,
			page.exitCode,
			page.line.includes('"path":"src/a.ts"'),
		],
		[true, 0, 0, 0, 0, 0, true],
	);
});

it("subTool routes ack (valid and invalid sentence) and report", async () => {
	const ackOk = await Effect.runPromise(
		run(commands, ["ack", handle, ackSentence]),
	);
	const ackBad = await Effect.runPromise(run(commands, ["ack", handle, "no"]));
	const reported = await Effect.runPromise(
		run(commands, [
			"report",
			JSON.stringify({
				probe: handle,
				rule: sampleRule.id,
				verdict: "clean",
			}),
		]),
	);

	assert.deepEqual(
		[
			ackOk.exitCode,
			ackBad.exitCode,
			ackBad.line.includes('"workflow":["Step 1"]'),
			reported.exitCode,
			reported.line.includes('"remaining":[]'),
		],
		[0, 1, true, 0, true],
	);
});
