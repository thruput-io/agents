import { Effect } from "effect";
import document from "../../../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import { encodeAckResponse } from "../../codecs/sub/ack-response.ts";
import { encodeDefineResponse } from "../../codecs/sub/define-response.ts";
import { encodeInstructionsResponse } from "../../codecs/sub/instructions-response.ts";
import { encodeNextResponse } from "../../codecs/sub/next-response.ts";
import { encodePrevResponse } from "../../codecs/sub/prev-response.ts";
import { encodeReportResponse } from "../../codecs/sub/report-response.ts";
import { encodeRulesResponse } from "../../codecs/sub/rules-response.ts";
import type { BriefingController } from "../../controller/sub/briefing-controller.ts";
import type { PagingController } from "../../controller/sub/paging-controller.ts";
import type { ProgressController } from "../../controller/sub/progress-controller.ts";
import type {
	Acknowledgement,
	Instructions,
	NoReview,
	Probe,
	Rule,
} from "../../domain/index.ts";
import { type Answer, helpAnswer } from "../common/answer.ts";
import {
	type Arguments,
	ackCommandOf,
	defineCommandOf,
	instructionsCommandOf,
	nextCommandOf,
	prevCommandOf,
	reportCommandOf,
	rulesCommandOf,
} from "../common/command-line.ts";
import type { Commands } from "../common/runner.ts";

type Answered = Effect.Effect<Answer, Answer>;
type Standing = Effect.Effect<readonly Rule[], NoReview | Instructions>;

const briefingCommands = (briefing: BriefingController): Commands => ({
	instructions: (commandArguments: Arguments): Answered =>
		encodeInstructionsResponse(
			instructionsCommandOf(commandArguments).pipe(
				Effect.flatMap((probe: Probe) => briefing.instructions(probe)),
			),
		),
	rules: (commandArguments: Arguments): Answered =>
		encodeRulesResponse(
			rulesCommandOf(commandArguments).pipe(
				Effect.flatMap((probe: Probe) => briefing.rules(probe)),
			),
		),
	define: (commandArguments: Arguments): Answered =>
		encodeDefineResponse(
			defineCommandOf(commandArguments).pipe(
				Effect.flatMap(({ probe, term }) => briefing.define(probe, term)),
			),
		),
});

const pagingCommands = (paging: PagingController): Commands => ({
	next: (commandArguments: Arguments): Answered =>
		encodeNextResponse(
			nextCommandOf(commandArguments).pipe(
				Effect.flatMap(({ probe, turn }) => paging.next(probe, turn)),
			),
		),
	prev: (commandArguments: Arguments): Answered =>
		encodePrevResponse(
			prevCommandOf(commandArguments).pipe(
				Effect.flatMap(({ probe, turn }) => paging.prev(probe, turn)),
			),
		),
});

const progressCommands = (progress: ProgressController): Commands => ({
	ack: (commandArguments: Arguments): Answered =>
		encodeAckResponse(
			ackCommandOf(commandArguments).pipe(
				Effect.flatMap(
					({ probe, sent }): Standing =>
						sent.pipe(
							Effect.matchEffect({
								onSuccess: (acknowledgement: Acknowledgement): Standing =>
									progress.ack(probe, acknowledgement),
								onFailure: (): Standing => progress.standing(probe),
							}),
						),
				),
			),
		),
	report: (commandArguments: Arguments): Answered =>
		encodeReportResponse(
			reportCommandOf(commandArguments).pipe(
				Effect.flatMap(({ probe, verdict }) => progress.report(probe, verdict)),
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
	...progressCommands(progress),
	"-h": (): Answered => Effect.succeed(helpAnswer(document)),
});

export { subTool };
