import { z } from "zod";
import { Acknowledgement } from "../domain/acknowledgement.ts";
import { AcknowledgementRequest } from "../domain/acknowledgement-request.ts";
import { Back } from "../domain/back.ts";
import { Context } from "../domain/context.ts";
import { Definition } from "../domain/definition.ts";
import { Forward } from "../domain/forward.ts";
import { Page } from "../domain/page.ts";
import { Probe } from "../domain/probe.ts";
import { Rule } from "../domain/rule.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { Usage } from "../domain/usage.ts";
import { Verdict } from "../domain/verdict.ts";
import { Workflow } from "../domain/workflow.ts";
import { AckBody } from "../generated/codecs/review-tool-probe.g.ts";
import { AcknowledgementRequestText } from "../generated/domain/acknowledgement-request-text.g.ts";
import { AcknowledgementSentence } from "../generated/domain/acknowledgement-sentence.g.ts";
import { DefinitionText } from "../generated/domain/definition-text.g.ts";
import { PageText } from "../generated/domain/page-text.g.ts";
import { ProbeTask } from "../generated/domain/probe-task.g.ts";
import { ProbeToken } from "../generated/domain/probe-token.g.ts";
import { RuleId } from "../generated/domain/rule-id.g.ts";
import { TargetAddress } from "../generated/domain/target-address.g.ts";
import { UsageLine } from "../generated/domain/usage-line.g.ts";
import { WorkflowStep } from "../generated/domain/workflow-step.g.ts";

interface Kind<Value> {
	readonly prototype: Value;
	[Symbol.hasInstance]: (value: object) => boolean;
}

const instanceOf = <Value extends object>(
	kind: Kind<Value>,
): z.ZodCustom<Value, Value> =>
	z.custom<Value>(
		(value) =>
			typeof value === "object" && value !== null && value instanceof kind,
	);

const TargetUrlCodec = z.codec(TargetAddress, instanceOf(TargetUrl), {
	decode: (address: TargetAddress): TargetUrl => TargetUrl.of({ address }),
	encode: (value: TargetUrl): TargetAddress => TargetUrl.shapeOf(value).address,
});

const ProbeCodec = z.codec(ProbeToken, instanceOf(Probe), {
	decode: (token: ProbeToken): Probe => Probe.of({ token }),
	encode: (value: Probe): ProbeToken => Probe.shapeOf(value).token,
});

const RuleCodec = z.codec(RuleId, instanceOf(Rule), {
	decode: (id: RuleId): Rule => Rule.of({ id }),
	encode: (value: Rule): RuleId => Rule.shapeOf(value).id,
});

const VerdictCodec = z.codec(RuleId, instanceOf(Verdict), {
	decode: (id: RuleId): Verdict => Verdict.on(Rule.of({ id })),
	encode: (verdict: Verdict): RuleId =>
		Rule.shapeOf(Verdict.ruleOf(verdict)).id,
});

const forward = (): Forward => Forward.create();
const back = (): Back => Back.create();

const PageCodec = z.codec(PageText, instanceOf(Page), {
	decode: (text: PageText): Page => Page.of({ text }),
	encode: (value: Page): PageText => Page.shapeOf(value).text,
});

const DefinitionCodec = z.codec(DefinitionText, instanceOf(Definition), {
	decode: (text: DefinitionText): Definition => Definition.of({ text }),
	encode: (value: Definition): DefinitionText => Definition.shapeOf(value).text,
});

const UsageLines = z.array(UsageLine);
const WorkflowSteps = z.array(WorkflowStep);

const AcknowledgementCodec = z.codec(
	AckBody.shape.acknowledgement.pipe(AcknowledgementSentence),
	instanceOf(Acknowledgement),
	{
		decode: (sentence: AcknowledgementSentence): Acknowledgement =>
			Acknowledgement.of({ sentence }),
		encode: (value: Acknowledgement): AcknowledgementSentence =>
			Acknowledgement.shapeOf(value).sentence,
	},
);

const AcknowledgementRequestCodec = z.codec(
	AcknowledgementRequestText,
	instanceOf(AcknowledgementRequest),
	{
		decode: (text: AcknowledgementRequestText): AcknowledgementRequest =>
			AcknowledgementRequest.of({ text }),
		encode: (value: AcknowledgementRequest): AcknowledgementRequestText =>
			AcknowledgementRequest.shapeOf(value).text,
	},
);

const ContextCodec = z.codec(ProbeTask, instanceOf(Context), {
	decode: (task: z.output<typeof ProbeTask>): Context => Context.of({ task }),
	encode: (value: Context): z.output<typeof ProbeTask> =>
		Context.shapeOf(value).task,
});

const UsageCodec = z.codec(UsageLines, instanceOf(Usage), {
	decode: (commands: z.output<typeof UsageLines>): Usage =>
		Usage.of({ commands }),
	encode: (value: Usage): z.output<typeof UsageLines> =>
		Usage.shapeOf(value).commands,
});

const WorkflowCodec = z.codec(WorkflowSteps, instanceOf(Workflow), {
	decode: (steps: z.output<typeof WorkflowSteps>): Workflow =>
		Workflow.of({ steps }),
	encode: (value: Workflow): z.output<typeof WorkflowSteps> =>
		Workflow.shapeOf(value).steps,
});

export type { PageText } from "../generated/domain/page-text.g.ts";
export {
	AcknowledgementCodec,
	AcknowledgementRequestCodec,
	back,
	ContextCodec,
	DefinitionCodec,
	forward,
	instanceOf,
	PageCodec,
	ProbeCodec,
	RuleCodec,
	TargetUrlCodec,
	UsageCodec,
	VerdictCodec,
	WorkflowCodec,
};
