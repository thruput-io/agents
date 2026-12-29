import { Effect } from "effect";
import document from "../../../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import { encode as encodeAck } from "../../codecs/sub/ack-response.ts";
import { encode as encodeContext } from "../../codecs/sub/context-response.ts";
import { encode as encodeDefine } from "../../codecs/sub/define-response.ts";
import { encode as encodeInstructions } from "../../codecs/sub/instructions-response.ts";
import { encode as encodePage } from "../../codecs/sub/page-response.ts";
import { encode as encodeReport } from "../../codecs/sub/report-response.ts";
import { encode as encodeRules } from "../../codecs/sub/rules-response.ts";
import type { BriefingController } from "../../controller/sub/briefing-controller.ts";
import type { ContextController } from "../../controller/sub/context-controller.ts";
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
	contextCommandOf,
	defineCommandOf,
	instructionsCommandOf,
	pageCommandOf,
	reportCommandOf,
	rulesCommandOf,
} from "../common/command-line.ts";
import { encodedAnswer } from "../common/parsing.ts";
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
type ContextActions = Pick<ContextController, "context">;
type PagingActions = Pick<PagingController, "page">;
type ProgressActions = Pick<ProgressController, "ack" | "report">;

interface SubControllers {
	readonly briefing: BriefingActions;
	readonly context: ContextActions;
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
		encodedAnswer(
			encodeInstructions,
			instructionsCommandOf(probeHandle).pipe(
				Effect.flatMap((probe: readonly [Probe, Session]) =>
					briefing.instructions(probe),
				),
			),
		),
	rules: (): Answered =>
		encodedAnswer(
			encodeRules,
			rulesCommandOf(probeHandle).pipe(
				Effect.flatMap((probe: readonly [Probe, Session]) =>
					briefing.rules(probe),
				),
			),
		),
	define: (commandArguments: Arguments): Answered =>
		encodedAnswer(
			encodeDefine,
			defineCommandOf(probeHandle, commandArguments).pipe(
				Effect.flatMap((pair) => briefing.define(pair[1])),
			),
		),
});

const pagingCommands = (
	probeHandle: ProbeHandle,
	paging: PagingActions,
	context: ContextActions,
): Commands => ({
	context: (): Answered =>
		encodedAnswer(
			encodeContext,
			contextCommandOf(probeHandle).pipe(
				Effect.flatMap((session: Session) => context.context(session)),
			),
		),
	page: (commandArguments: Arguments): Answered =>
		encodedAnswer(
			encodePage,
			pageCommandOf(probeHandle, commandArguments).pipe(
				Effect.flatMap(([probe, steps]) => paging.page(probe[1], steps)),
			),
		),
});

const progressCommands = (
	probeHandle: ProbeHandle,
	controllers: Pick<SubControllers, "briefing" | "progress">,
): Commands => ({
	ack: (commandArguments: Arguments): Answered =>
		encodedAnswer(
			encodeAck,
			ackCommandOf(probeHandle, commandArguments).pipe(
				Effect.flatMap(
					(pair): Standing =>
						pair[1].pipe(
							Effect.matchEffect({
								onSuccess: (): Standing => controllers.progress.ack(pair[0]),
								onFailure: (): Standing =>
									controllers.briefing
										.instructions(pair[0])
										.pipe(Effect.flatMap((told) => Effect.fail(told))),
							}),
						),
				),
			),
		),
	report: (commandArguments: Arguments): Answered =>
		encodedAnswer(
			encodeReport,
			reportCommandOf(probeHandle, commandArguments).pipe(
				Effect.flatMap((pair) => controllers.progress.report(pair[0], pair[1])),
			),
		),
});

const subTool = (
	probeHandle: ProbeHandle,
	controllers: SubControllers,
): Commands => ({
	...briefingCommands(probeHandle, controllers.briefing),
	...pagingCommands(probeHandle, controllers.paging, controllers.context),
	...progressCommands(probeHandle, controllers),
	"-h": (): Answered => Effect.succeed(helpAnswer(document)),
});

export { probeUsage, subTool };
