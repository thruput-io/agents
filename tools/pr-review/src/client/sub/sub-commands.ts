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
	Ledger,
	NotValid,
	Probe,
	Session,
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
import type { ProbeHandle } from "../common/probe-handle.ts";
import type { Commands } from "../common/runner.ts";

type Answered = Effect.Effect<Answer, Answer>;
type Standing = Effect.Effect<
	readonly [Ledger, number],
	Instructions | NotValid
>;

type BriefingActions = Pick<
	BriefingController,
	"instructions" | "rules" | "define"
>;
type PagingActions = Pick<PagingController, "page">;
type ProgressActions = Pick<ProgressController, "ack" | "report">;

interface SubControllers {
	readonly briefing: BriefingActions;
	readonly paging: PagingActions;
	readonly progress: ProgressActions;
}

const probeUsage: readonly string[] = Object.values(document.paths)
	.filter(
		(entry) =>
			entry.put.operationId !== document.paths["/instructions"].put.operationId,
	)
	.map((entry) => entry.put.description);

const briefingCommands = (
	probeHandle: ProbeHandle,
	briefing: BriefingActions,
): Commands => ({
	instructions: (): Answered =>
		encodeInstructions(
			instructionsCommandOf(probeHandle).pipe(
				Effect.flatMap((probe: readonly [Probe, Session]) =>
					briefing.instructions(probe),
				),
			),
		),
	rules: (): Answered =>
		encodeRules(
			rulesCommandOf(probeHandle).pipe(
				Effect.flatMap((probe: readonly [Probe, Session]) =>
					briefing.rules(probe),
				),
			),
		),
	define: (commandArguments: Arguments): Answered =>
		encodeDefine(
			defineCommandOf(probeHandle, commandArguments).pipe(
				Effect.flatMap((pair) => briefing.define(pair[1])),
			),
		),
});

const pagingCommands = (
	probeHandle: ProbeHandle,
	paging: PagingActions,
): Commands => ({
	page: (commandArguments: Arguments): Answered =>
		encodePage(
			pageCommandOf(probeHandle, commandArguments).pipe(
				Effect.flatMap(([probe, steps]) => paging.page(probe[1], steps)),
			),
		),
});

const progressCommands = (
	probeHandle: ProbeHandle,
	{ briefing, progress }: Pick<SubControllers, "briefing" | "progress">,
): Commands => ({
	ack: (commandArguments: Arguments): Answered =>
		encodeAck(
			ackCommandOf(probeHandle, commandArguments).pipe(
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
			reportCommandOf(probeHandle, commandArguments).pipe(
				Effect.flatMap(([probe, verdict]) => progress.report(probe, verdict)),
			),
		),
});

const subTool = (
	probeHandle: ProbeHandle,
	controllers: SubControllers,
): Commands => ({
	...briefingCommands(probeHandle, controllers.briefing),
	...pagingCommands(probeHandle, controllers.paging),
	...progressCommands(probeHandle, controllers),
	"-h": (): Answered => Effect.succeed(helpAnswer(document)),
});

export { probeUsage, subTool };
