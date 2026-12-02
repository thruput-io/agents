import { Match } from "effect";
import { z } from "zod";
import { Instructions } from "../domain/instructions.ts";
import { Rule } from "../domain/rule.ts";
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
	AcknowledgementRequestCodec,
	ContextCodec,
	instanceOf,
	RuleCodec,
	UsageCodec,
	WorkflowCodec,
} from "./domain-codecs.ts";
import {
	type Failure,
	FailureAnswerCodec,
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
	rules.map((rule: Rule): RuleId => RuleCodec.encode(rule));

const rulesFrom = (ids: readonly RuleId[]): Rule[] =>
	ids.map((id: RuleId): Rule => RuleCodec.decode(id));

const RulesAnswerCodec = z.codec(
	Rules200Response,
	z.array(instanceOf(Rule)).readonly(),
	{
		decode: ({ rules }: Rules): readonly Rule[] => rulesFrom(rules),
		encode: (rules: readonly Rule[]): Rules => ({ rules: idsOf(rules) }),
	},
);

const StandingAnswerCodec = z.codec(
	Ack200Response,
	z.array(instanceOf(Rule)).readonly(),
	{
		decode: ({ remaining }: Standing): readonly Rule[] => rulesFrom(remaining),
		encode: (remaining: readonly Rule[]): Standing => ({
			remaining: idsOf(remaining),
		}),
	},
);

const InstructionsAnswerCodec = z.codec(
	Instructions200Response,
	instanceOf(Instructions),
	{
		decode: ({ workflow, context, usage, request }: Told): Instructions =>
			Instructions.of(
				WorkflowCodec.decode(workflow),
				ContextCodec.decode(context),
				UsageCodec.decode(usage),
			).asking(AcknowledgementRequestCodec.decode(request)),
		encode: (instructions: Instructions): Told => ({
			workflow: WorkflowCodec.encode(instructions.workflow()),
			context: ContextCodec.encode(instructions.context()),
			usage: UsageCodec.encode(instructions.usage()),
			request: AcknowledgementRequestCodec.encode(instructions.request()),
		}),
	},
);

const isInstructions = (
	refused: Instructions | Failure,
): refused is Instructions => refused instanceof Instructions;

const isFailure = (refused: Instructions | Failure): refused is Failure =>
	!isInstructions(refused);

const isRefusal = (notReady: NotReady): notReady is Refusal =>
	"failure" in notReady;

const isTold = (notReady: NotReady): notReady is Told => !isRefusal(notReady);

const NotReadyAnswerCodec = z.codec(
	AckDefaultResponse,
	z.custom<Instructions | Failure>(),
	{
		decode: (notReady: NotReady): Instructions | Failure =>
			Match.value(notReady).pipe(
				Match.when(
					isRefusal,
					(refusal: Refusal): Failure => FailureAnswerCodec.decode(refusal),
				),
				Match.when(
					isTold,
					(told: Told): Instructions => InstructionsAnswerCodec.decode(told),
				),
				Match.exhaustive,
			),
		encode: (refused: Instructions | Failure): NotReady =>
			Match.value(refused).pipe(
				Match.when(
					isInstructions,
					(instructions: Instructions): NotReady =>
						InstructionsAnswerCodec.encode(instructions),
				),
				Match.when(
					isFailure,
					(failure: Failure): Refusal => FailureAnswerCodec.encode(failure),
				),
				Match.exhaustive,
			),
	},
);

export type { Defined, NotReady, Paged, Rules, Standing, Told };
export {
	InstructionsAnswerCodec,
	NotReadyAnswerCodec,
	RulesAnswerCodec,
	StandingAnswerCodec,
};
