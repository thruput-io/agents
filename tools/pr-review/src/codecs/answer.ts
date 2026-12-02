import { Match } from "effect";
import type { z } from "zod";
import { Instructions } from "../domain/instructions.ts";
import type { Rule } from "../domain/rule.ts";
import {
	Ack200Response,
	AckDefaultResponse,
	type Define200Response,
	Instructions200Response,
	type Next200Response,
	type Prev200Response,
	type Report200Response,
	Rules200Response,
} from "../generated/client/review-tool-probe.g.ts";
import type { RuleId } from "../generated/domain/rule-id.g.ts";
import {
	encodeAcknowledgementRequest,
	encodeContext,
	encodeRule,
	encodeUsage,
	encodeWorkflow,
} from "./domain-codecs.ts";
import {
	encodeFailureAnswer,
	type Failure,
	type Refusal,
} from "./failure-answer.ts";

type Rules = z.infer<typeof Rules200Response>;
type Standing = z.infer<typeof Ack200Response> &
	z.infer<typeof Report200Response>;
type Told = z.infer<typeof Instructions200Response>;
type Defined = z.infer<typeof Define200Response>;
type Paged = z.infer<typeof Next200Response> & z.infer<typeof Prev200Response>;
type NotReady = z.infer<typeof AckDefaultResponse>;

const idsOf = (rules: readonly Rule[]): RuleId[] =>
	rules.map((rule: Rule): RuleId => encodeRule(rule));

const encodeRulesAnswer = (rules: readonly Rule[]): Rules =>
	Rules200Response.encode({ rules: idsOf(rules) });

const encodeStandingAnswer = (remaining: readonly Rule[]): Standing =>
	Ack200Response.encode({ remaining: idsOf(remaining) });

const encodeInstructionsAnswer = (instructions: Instructions): Told =>
	Instructions200Response.encode({
		workflow: encodeWorkflow(instructions.workflow()),
		context: encodeContext(instructions.context()),
		usage: encodeUsage(instructions.usage()),
		request: encodeAcknowledgementRequest(instructions.request()),
	});

const isInstructions = (
	refused: Instructions | Failure,
): refused is Instructions => refused instanceof Instructions;

const isFailure = (refused: Instructions | Failure): refused is Failure =>
	!isInstructions(refused);

const encodeNotReadyAnswer = (refused: Instructions | Failure): NotReady =>
	AckDefaultResponse.encode(
		Match.value(refused).pipe(
			Match.when(
				isInstructions,
				(instructions: Instructions): NotReady =>
					encodeInstructionsAnswer(instructions),
			),
			Match.when(
				isFailure,
				(failure: Failure): Refusal => encodeFailureAnswer(failure),
			),
			Match.exhaustive,
		),
	);

export type { Defined, NotReady, Paged, Rules, Standing, Told };
export {
	encodeInstructionsAnswer,
	encodeNotReadyAnswer,
	encodeRulesAnswer,
	encodeStandingAnswer,
};
