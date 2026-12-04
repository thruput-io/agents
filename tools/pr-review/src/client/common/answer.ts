import { EOL } from "node:os";
import { z } from "zod";
import type {
	PrintedLine,
	UsageLine,
} from "../../generated/client/cli-io.g.ts";
import {
	Prepare200Response,
	PrepareDefaultResponse,
	StatusDefaultResponse,
} from "../../generated/client/review-tool.g.ts";
import {
	Ack200Response,
	AckDefaultResponse,
	Define200Response,
	DefineDefaultResponse,
	Instructions200Response,
	InstructionsDefaultResponse,
	Next200Response,
	NextDefaultResponse,
	ReportDefaultResponse,
	Rules200Response,
	RulesDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";

const Help = z.object({
	description: Instructions200Response.shape.usage.element,
	commands: z.record(
		Instructions200Response.shape.usage.element,
		Instructions200Response.shape.usage.element,
	),
});

interface HelpAnswer {
	readonly description: UsageLine;
	readonly commands: Readonly<Record<UsageLine, UsageLine>>;
}

interface Described {
	readonly operationId: UsageLine;
	readonly description: UsageLine;
}

interface ClientDocument {
	readonly info: { readonly description: UsageLine };
	readonly paths: Readonly<
		Record<UsageLine, Readonly<Record<UsageLine, Described>>>
	>;
}

const AnswerShape = z.union([
	Prepare200Response,
	PrepareDefaultResponse,
	StatusDefaultResponse,
	Instructions200Response,
	InstructionsDefaultResponse,
	Ack200Response,
	AckDefaultResponse,
	Rules200Response,
	RulesDefaultResponse,
	Define200Response,
	DefineDefaultResponse,
	Next200Response,
	NextDefaultResponse,
	ReportDefaultResponse,
	Help,
]);

type Answer = z.infer<typeof AnswerShape>;

const AnswerJson = z.codec(
	Instructions200Response.shape.usage.element,
	AnswerShape,
	{
		decode: (text: PrintedLine): z.input<typeof AnswerShape> =>
			JSON.parse(text),
		encode: (value: z.input<typeof AnswerShape>): PrintedLine =>
			JSON.stringify(value),
	},
);

const operationsIn = ({ paths }: ClientDocument): readonly Described[] =>
	Object.values(paths).flatMap((methods): readonly Described[] =>
		Object.values(methods),
	);

const usageIn = (document: ClientDocument): UsageLine[] =>
	operationsIn(document).map(
		({ description }: Described): UsageLine => description,
	);

const helpAnswer = (document: ClientDocument): HelpAnswer => ({
	description: document.info.description,
	commands: Object.fromEntries(
		operationsIn(document).map(({ operationId, description }: Described) => [
			operationId,
			description,
		]),
	),
});

const answerLine = (answer: Answer): PrintedLine =>
	AnswerJson.encode(answer).concat(EOL);

export type { Answer };
export { answerLine, helpAnswer, usageIn };
