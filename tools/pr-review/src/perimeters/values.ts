import { z } from "zod";
import { Acknowledgement } from "../domain/acknowledgement.ts";
import { AcknowledgementRequest } from "../domain/acknowledgement-request.ts";
import { Context } from "../domain/context.ts";
import { Definition } from "../domain/definition.ts";
import { Page } from "../domain/page.ts";
import { Probe } from "../domain/probe.ts";
import { Rule } from "../domain/rule.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { Usage } from "../domain/usage.ts";
import { Workflow } from "../domain/workflow.ts";
import { Acknowledgement as AcknowledgementShape } from "../generated/domain/acknowledgement.g.ts";
import { AcknowledgementRequest as AcknowledgementRequestShape } from "../generated/domain/acknowledgement-request.g.ts";
import { AcknowledgementRequestText } from "../generated/domain/acknowledgement-request-text.g.ts";
import { AcknowledgementSentence } from "../generated/domain/acknowledgement-sentence.g.ts";
import { Context as ContextShape } from "../generated/domain/context.g.ts";
import { Definition as DefinitionShape } from "../generated/domain/definition.g.ts";
import { DefinitionText } from "../generated/domain/definition-text.g.ts";
import { Page as PageShape } from "../generated/domain/page.g.ts";
import { PageText } from "../generated/domain/page-text.g.ts";
import { Probe as ProbeShape } from "../generated/domain/probe.g.ts";
import { ProbeToken } from "../generated/domain/probe-token.g.ts";
import { Rule as RuleShape } from "../generated/domain/rule.g.ts";
import { RuleId } from "../generated/domain/rule-id.g.ts";
import { TargetAddress } from "../generated/domain/target-address.g.ts";
import { TargetUrl as TargetUrlShape } from "../generated/domain/target-url.g.ts";
import { Usage as UsageShape } from "../generated/domain/usage.g.ts";
import { Workflow as WorkflowShape } from "../generated/domain/workflow.g.ts";

const TargetUrlCodec = z.codec(
	TargetAddress,
	z.custom<TargetUrl>((value): boolean => value instanceof TargetUrl),
	{
		decode: (address: TargetAddress): TargetUrl =>
			Reflect.construct(TargetUrl, [TargetUrlShape.parse({ address })]),
		encode: (value: TargetUrl): TargetAddress =>
			TargetUrlShape.parse(value).address,
	},
);

const ProbeCodec = z.codec(
	ProbeToken,
	z.custom<Probe>((value): boolean => value instanceof Probe),
	{
		decode: (token: ProbeToken): Probe =>
			Reflect.construct(Probe, [ProbeShape.parse({ token })]),
		encode: (value: Probe): ProbeToken => ProbeShape.parse(value).token,
	},
);

const RuleCodec = z.codec(
	RuleId,
	z.custom<Rule>((value): boolean => value instanceof Rule),
	{
		decode: (id: RuleId): Rule =>
			Reflect.construct(Rule, [RuleShape.parse({ id })]),
		encode: (value: Rule): RuleId => RuleShape.parse(value).id,
	},
);

const PageCodec = z.codec(
	PageText,
	z.custom<Page>((value): boolean => value instanceof Page),
	{
		decode: (text: PageText): Page =>
			Reflect.construct(Page, [PageShape.parse({ text })]),
		encode: (value: Page): PageText => PageShape.parse(value).text,
	},
);

const DefinitionCodec = z.codec(
	DefinitionText,
	z.custom<Definition>((value): boolean => value instanceof Definition),
	{
		decode: (text: DefinitionText): Definition =>
			Reflect.construct(Definition, [DefinitionShape.parse({ text })]),
		encode: (value: Definition): DefinitionText =>
			DefinitionShape.parse(value).text,
	},
);

const AcknowledgementCodec = z.codec(
	AcknowledgementSentence,
	z.custom<Acknowledgement>(
		(value): boolean => value instanceof Acknowledgement,
	),
	{
		decode: (sentence: AcknowledgementSentence): Acknowledgement =>
			Reflect.construct(Acknowledgement, [
				AcknowledgementShape.parse({ sentence }),
			]),
		encode: (value: Acknowledgement): AcknowledgementSentence =>
			AcknowledgementShape.parse(value).sentence,
	},
);

const AcknowledgementRequestCodec = z.codec(
	AcknowledgementRequestText,
	z.custom<AcknowledgementRequest>(
		(value): boolean => value instanceof AcknowledgementRequest,
	),
	{
		decode: (text: AcknowledgementRequestText): AcknowledgementRequest =>
			Reflect.construct(AcknowledgementRequest, [
				AcknowledgementRequestShape.parse({ text }),
			]),
		encode: (value: AcknowledgementRequest): AcknowledgementRequestText =>
			AcknowledgementRequestShape.parse(value).text,
	},
);

const ContextCodec = z.codec(
	ContextShape,
	z.custom<Context>((value): boolean => value instanceof Context),
	{ decode: Context.of, encode: Context.shapeOf },
);

const UsageCodec = z.codec(
	UsageShape,
	z.custom<Usage>((value): boolean => value instanceof Usage),
	{ decode: Usage.of, encode: Usage.shapeOf },
);

const WorkflowCodec = z.codec(
	WorkflowShape,
	z.custom<Workflow>((value): boolean => value instanceof Workflow),
	{ decode: Workflow.of, encode: Workflow.shapeOf },
);

export {
	AcknowledgementCodec,
	AcknowledgementRequestCodec,
	ContextCodec,
	DefinitionCodec,
	PageCodec,
	ProbeCodec,
	RuleCodec,
	TargetUrlCodec,
	UsageCodec,
	WorkflowCodec,
};
