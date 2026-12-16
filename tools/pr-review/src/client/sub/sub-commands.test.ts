import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test as it } from "node:test";
import { Effect } from "effect";
import { recordingHost } from "../../controller/common/ports-stand-in.test-support.ts";
import {
	emptyLedger,
	type Ledger,
	stubPersistence,
} from "../../controller/common/stand-in.test-support.ts";
import { BriefingController } from "../../controller/sub/briefing-controller.ts";
import { PagingController } from "../../controller/sub/paging-controller.ts";
import { ProgressController } from "../../controller/sub/progress-controller.ts";
import {
	NoPage,
	type NotAssigned,
	type NotStarted,
} from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import type {
	PageStanding,
	Pages,
	Persistence,
	Probe,
	Rule,
	SubAgent,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { Instructions } from "../../domain/instructions.ts";
import type { ProbeDir } from "../../domain/probe-dir.ts";
import { ProbeStanding } from "../../domain/probe-standing.ts";
import { Surface } from "../../domain/surface.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { run } from "../common/runner.ts";
import { probeUsage, subTool } from "./sub-commands.ts";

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
const surface = Surface.of({
	path: "src/a.ts",
	fragments: [
		{
			kind: "surface",
			side: "head",
			lines: [{ idToReportViolationOn: "src/a.ts:1", text: "const x = 1;" }],
		},
	],
});
const pageStanding: PageStanding = [[step], [step], surface];

const ackSentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";

const persistence: Persistence = {
	...stubPersistence([sampleRule]),
	readDefinitions: (): Promise<Definitions> =>
		Promise.resolve({
			definitions: [{ id: "Primitive", specification: "A scalar." }],
		}),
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
			standing: (remaining: readonly Rule[], total: number, maxTime: number) =>
				Effect.succeed(
					ProbeStanding.of(
						remaining,
						[Math.max(0, total - remaining.length), total],
						maxTime,
					),
				),
		}),
		assign: (verdict: Verdict): Effect.Effect<Verdict, NotAssigned> =>
			Effect.succeed(verdict),
		instructions: (): Instructions => told,
		launch: (): Effect.Effect<SubAgent, NotStarted> =>
			Effect.succeed({
				terminate: (): Effect.Effect<Probe> =>
					Effect.succeed("Failure Handling"),
			}),
	}),
	review: (): Effect.Effect<readonly [TargetUrl, "pending"]> =>
		Effect.succeed([TargetUrl.of("/r@a..b"), "pending"] as const),
	saveTarget: (target: TargetUrl): Effect.Effect<TargetUrl> =>
		Effect.succeed(target),
	recordPosting: (
		posting: "pending" | "posted" | "failed",
	): Effect.Effect<"pending" | "posted" | "failed"> => Effect.succeed(posting),
};

const workdirOf = (): Workdir => ({
	ensure: (): Effect.Effect<ValidatedWorkdir> => Effect.succeed(validated),
	open: (): Effect.Effect<ValidatedWorkdir> => Effect.succeed(validated),
});

const pagesOf = (): Pages => ({
	total: (): Effect.Effect<readonly Forward[], NoPage> =>
		Effect.succeed([step]),
	at: (): Effect.Effect<Surface, NoPage> => Effect.fail(NoPage),
	viewAt: (): Effect.Effect<PageStanding, NoPage> =>
		Effect.succeed(pageStanding),
	onSurface: (verdict: Verdict): Effect.Effect<Verdict> =>
		Effect.succeed(verdict),
});

const subAgentOf = (probe: Probe): SubAgent => ({
	terminate: (): Effect.Effect<Probe> => Effect.succeed(probe),
});

const commands = subTool(
	BriefingController.over(workdirOf, persistence, probeUsage),
	PagingController.over(workdirOf, pagesOf),
	ProgressController.over({
		workdirOf,
		pagesOf,
		persistence,
		subAgentOf,
		host: recordingHost([]),
	}),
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
			`{"probe":"${handle}","rule":"${sampleRule.id}","verdict":"clean"}`,
		]),
	);

	assert.deepEqual(
		[
			ackOk.exitCode,
			ackBad.exitCode,
			ackBad.line.includes('"workflow":'),
			reported.exitCode,
			reported.line.includes('"remaining":[]'),
		],
		[0, 1, true, 0, true],
	);
});
