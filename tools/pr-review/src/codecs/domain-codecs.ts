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

const decodeTargetUrl = (address: TargetAddress): TargetUrl =>
	TargetUrl.of({ address: TargetAddress.decode(address) });
const encodeTargetUrl = (value: TargetUrl): TargetAddress =>
	TargetAddress.encode(TargetUrl.shapeOf(value).address);

const decodeProbe = (token: ProbeToken): Probe =>
	Probe.of({ token: ProbeToken.decode(token) });
const encodeProbe = (value: Probe): ProbeToken =>
	ProbeToken.encode(Probe.shapeOf(value).token);

const decodeRule = (id: RuleId): Rule => Rule.of({ id: RuleId.decode(id) });
const encodeRule = (value: Rule): RuleId =>
	RuleId.encode(Rule.shapeOf(value).id);

const decodeVerdict = (id: RuleId): Verdict =>
	Verdict.on(Rule.of({ id: RuleId.decode(id) }));

const forward = (): Forward => Forward.create();
const back = (): Back => Back.create();

const decodePage = (text: PageText): Page =>
	Page.of({ text: PageText.decode(text) });
const encodePage = (value: Page): PageText =>
	PageText.encode(Page.shapeOf(value).text);

const decodeDefinition = (text: DefinitionText): Definition =>
	Definition.of({ text: DefinitionText.decode(text) });
const encodeDefinition = (value: Definition): DefinitionText =>
	DefinitionText.encode(Definition.shapeOf(value).text);

const UsageLines = z.array(UsageLine);
const WorkflowSteps = z.array(WorkflowStep);
const SentSentence = AckBody.shape.acknowledgement.pipe(
	AcknowledgementSentence,
);

const decodeAcknowledgement = (
	sentence: z.input<typeof SentSentence>,
): Acknowledgement =>
	Acknowledgement.of({ sentence: SentSentence.decode(sentence) });

const decodeAcknowledgementRequest = (
	text: AcknowledgementRequestText,
): AcknowledgementRequest =>
	AcknowledgementRequest.of({ text: AcknowledgementRequestText.decode(text) });
const encodeAcknowledgementRequest = (
	value: AcknowledgementRequest,
): AcknowledgementRequestText =>
	AcknowledgementRequestText.encode(AcknowledgementRequest.shapeOf(value).text);

const decodeContext = (task: ProbeTask): Context =>
	Context.of({ task: ProbeTask.decode(task) });
const encodeContext = (value: Context): ProbeTask =>
	ProbeTask.encode(Context.shapeOf(value).task);

const decodeUsage = (commands: z.output<typeof UsageLines>): Usage =>
	Usage.of({ commands: UsageLines.decode(commands) });
const encodeUsage = (value: Usage): z.output<typeof UsageLines> =>
	UsageLines.encode(Usage.shapeOf(value).commands);

const decodeWorkflow = (steps: z.output<typeof WorkflowSteps>): Workflow =>
	Workflow.of({ steps: WorkflowSteps.decode(steps) });
const encodeWorkflow = (value: Workflow): z.output<typeof WorkflowSteps> =>
	WorkflowSteps.encode(Workflow.shapeOf(value).steps);

export type { PageText } from "../generated/domain/page-text.g.ts";
export {
	back,
	decodeAcknowledgement,
	decodeAcknowledgementRequest,
	decodeContext,
	decodeDefinition,
	decodePage,
	decodeProbe,
	decodeRule,
	decodeTargetUrl,
	decodeUsage,
	decodeVerdict,
	decodeWorkflow,
	encodeAcknowledgementRequest,
	encodeContext,
	encodeDefinition,
	encodePage,
	encodeProbe,
	encodeRule,
	encodeTargetUrl,
	encodeUsage,
	encodeWorkflow,
	forward,
	instanceOf,
};
