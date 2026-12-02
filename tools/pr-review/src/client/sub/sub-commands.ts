import { Effect } from "effect";
import document from "../../../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import {
	InstructionsAnswerCodec,
	RulesAnswerCodec,
	StandingAnswerCodec,
} from "../../codecs/answer.ts";
import { DefinitionCodec, PageCodec } from "../../codecs/domain-codecs.ts";
import { BriefingController } from "../../controller/sub/briefing-controller.ts";
import { PagingController } from "../../controller/sub/paging-controller.ts";
import { ProgressController } from "../../controller/sub/progress-controller.ts";
import type { Acknowledgement } from "../../domain/acknowledgement.ts";
import type { Agent } from "../../domain/agent.ts";
import type { Definition } from "../../domain/definition.ts";
import type { Host } from "../../domain/host.ts";
import type { Instructions } from "../../domain/instructions.ts";
import type { NoReview } from "../../domain/no-review.ts";
import type { Page } from "../../domain/page.ts";
import type { Probe } from "../../domain/probe.ts";
import type { ReviewStore } from "../../domain/review-store.ts";
import type { Rule } from "../../domain/rule.ts";
import {
	type Answer,
	failureAnswer,
	helpAnswer,
	notReadyAnswer,
} from "../common/answer.ts";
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
		instructionsCommandOf(commandArguments).pipe(
			Effect.flatMap((probe: Probe) => briefing.instructions(probe)),
			Effect.map((instructions: Instructions) =>
				InstructionsAnswerCodec.encode(instructions),
			),
			Effect.mapError(failureAnswer),
		),
	rules: (commandArguments: Arguments): Answered =>
		rulesCommandOf(commandArguments).pipe(
			Effect.flatMap((probe: Probe) => briefing.rules(probe)),
			Effect.map((rules: readonly Rule[]) => RulesAnswerCodec.encode(rules)),
			Effect.mapError(failureAnswer),
		),
	define: (commandArguments: Arguments): Answered =>
		defineCommandOf(commandArguments).pipe(
			Effect.flatMap(({ probe, term }) => briefing.define(probe, term)),
			Effect.map((definition: Definition) =>
				DefinitionCodec.encode(definition),
			),
			Effect.mapError(failureAnswer),
		),
});

const pagingCommands = (paging: PagingController): Commands => ({
	next: (commandArguments: Arguments): Answered =>
		nextCommandOf(commandArguments).pipe(
			Effect.flatMap(({ probe, turn }) => paging.next(probe, turn)),
			Effect.map((page: Page) => PageCodec.encode(page)),
			Effect.mapError(failureAnswer),
		),
	prev: (commandArguments: Arguments): Answered =>
		prevCommandOf(commandArguments).pipe(
			Effect.flatMap(({ probe, turn }) => paging.prev(probe, turn)),
			Effect.map((page: Page) => PageCodec.encode(page)),
			Effect.mapError(failureAnswer),
		),
});

const progressCommands = (progress: ProgressController): Commands => ({
	ack: (commandArguments: Arguments): Answered =>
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
			Effect.map((remaining: readonly Rule[]) =>
				StandingAnswerCodec.encode(remaining),
			),
			Effect.mapError(notReadyAnswer),
		),
	report: (commandArguments: Arguments): Answered =>
		reportCommandOf(commandArguments).pipe(
			Effect.flatMap(({ probe, verdict }) => progress.report(probe, verdict)),
			Effect.map((remaining: readonly Rule[]) =>
				StandingAnswerCodec.encode(remaining),
			),
			Effect.mapError(notReadyAnswer),
		),
});

const subTool = (host: Host, store: ReviewStore, agent: Agent): Commands => ({
	...briefingCommands(BriefingController.over(store)),
	...pagingCommands(PagingController.over(store)),
	...progressCommands(ProgressController.over(host, store, agent)),
	"-h": (): Answered => Effect.succeed(helpAnswer(document)),
});

export { subTool };
