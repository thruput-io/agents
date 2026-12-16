import { Effect } from "effect";
import document from "../../../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import { encode as encodeAck } from "../../codecs/sub/ack-response.ts";
import { encode as encodeDefine } from "../../codecs/sub/define-response.ts";
import { encode as encodeInstructions } from "../../codecs/sub/instructions-response.ts";
import { encode as encodePage } from "../../codecs/sub/page-response.ts";
import { encode as encodeReport } from "../../codecs/sub/report-response.ts";
import { encode as encodeRules } from "../../codecs/sub/rules-response.ts";
import type { BriefingController } from "../../controller/sub/briefing-controller.ts";
import type { PagingController } from "../../controller/sub/paging-controller.ts";
import type { ProgressController } from "../../controller/sub/progress-controller.ts";
import type {
	Instructions,
	NotValid,
	Probe,
	ProbeStanding,
} from "../../domain/index.ts";
import { type Answer, helpAnswer } from "../common/answer.ts";
import {
	type Arguments,
	ackCommandOf,
	defineCommandOf,
	instructionsCommandOf,
	pageCommandOf,
	reportCommandOf,
	rulesCommandOf,
} from "../common/command-line.ts";
import type { Commands } from "../common/runner.ts";

type Answered = Effect.Effect<Answer, Answer>;
type Standing = Effect.Effect<ProbeStanding, Instructions | NotValid>;

const probeUsage: readonly string[] = Object.values(document.paths)
	.filter(
		(entry) =>
			entry.put.operationId !== document.paths["/instructions"].put.operationId,
	)
	.map((entry) => entry.put.description);

const briefingCommands = (briefing: BriefingController): Commands => ({
	instructions: (commandArguments: Arguments): Answered =>
		encodeInstructions(
			instructionsCommandOf(commandArguments).pipe(
				Effect.flatMap((probe: readonly [Probe, string]) =>
					briefing.instructions(probe),
				),
			),
		),
	rules: (commandArguments: Arguments): Answered =>
		encodeRules(
			rulesCommandOf(commandArguments).pipe(
				Effect.flatMap((probe: readonly [Probe, string]) =>
					briefing.rules(probe),
				),
			),
		),
	define: (commandArguments: Arguments): Answered =>
		encodeDefine(
			defineCommandOf(commandArguments).pipe(
				Effect.flatMap(([, term]) => briefing.define(term)),
			),
		),
});

const pagingCommands = (paging: PagingController): Commands => ({
	page: (commandArguments: Arguments): Answered =>
		encodePage(
			pageCommandOf(commandArguments).pipe(
				Effect.flatMap(([probe, steps]) => paging.page(probe, steps)),
			),
		),
});

const progressCommands = (
	briefing: BriefingController,
	progress: ProgressController,
): Commands => ({
	ack: (commandArguments: Arguments): Answered =>
		encodeAck(
			ackCommandOf(commandArguments).pipe(
				Effect.flatMap(
					([probe, sent]): Standing =>
						sent.pipe(
							Effect.matchEffect({
								onSuccess: (): Standing => progress.ack(probe),
								onFailure: (): Standing =>
									briefing
										.instructions(probe)
										.pipe(Effect.flatMap((told) => Effect.fail(told))),
							}),
						),
				),
			),
		),
	report: (commandArguments: Arguments): Answered =>
		encodeReport(
			reportCommandOf(commandArguments).pipe(
				Effect.flatMap(([probe, verdict]) => progress.report(probe, verdict)),
			),
		),
});

const subTool = (
	briefing: BriefingController,
	paging: PagingController,
	progress: ProgressController,
): Commands => ({
	...briefingCommands(briefing),
	...pagingCommands(paging),
	...progressCommands(briefing, progress),
	"-h": (): Answered => Effect.succeed(helpAnswer(document)),
});

export { probeUsage, subTool };
