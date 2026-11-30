import type { z } from "zod";
import type { Definition } from "../domain/definition.ts";
import type { Instructions } from "../domain/instructions.ts";
import type { Page } from "../domain/page.ts";
import type { Rule } from "../domain/rule.ts";
import type {
	Ack200Response,
	Define200Response,
	Instructions200Response,
	Next200Response,
	Prev200Response,
	Report200Response,
	Rules200Response,
} from "../generated/perimeters/review-tool-probe.g.ts";
import {
	AcknowledgementRequestCodec,
	ContextCodec,
	DefinitionCodec,
	PageCodec,
	RuleCodec,
	UsageCodec,
	WorkflowCodec,
} from "./values.ts";

type Rules = z.infer<typeof Rules200Response>;
type Standing = z.infer<typeof Ack200Response> &
	z.infer<typeof Report200Response>;
type Told = z.infer<typeof Instructions200Response>;
type Defined = z.infer<typeof Define200Response>;
type Paged = z.infer<typeof Next200Response> & z.infer<typeof Prev200Response>;

const idsOf = (rules: readonly Rule[]): string[] =>
	rules.map((rule: Rule): string => RuleCodec.encode(rule));

const rulesAnswer = (rules: readonly Rule[]): Rules => ({
	rules: idsOf(rules),
});

const standingAnswer = (remaining: readonly Rule[]): Standing => ({
	remaining: idsOf(remaining),
});

const definitionAnswer = (definition: Definition): Defined =>
	DefinitionCodec.encode(definition);

const pageAnswer = (page: Page): Paged => PageCodec.encode(page);

const instructionsAnswer = (instructions: Instructions): Told => ({
	workflow: WorkflowCodec.encode(instructions.workflow()),
	context: ContextCodec.encode(instructions.context()),
	usage: UsageCodec.encode(instructions.usage()),
	request: AcknowledgementRequestCodec.encode(instructions.request()),
});

export type { Defined, Paged, Rules, Standing, Told };
export {
	definitionAnswer,
	instructionsAnswer,
	pageAnswer,
	rulesAnswer,
	standingAnswer,
};
