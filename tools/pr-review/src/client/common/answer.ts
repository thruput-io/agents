import { EOL } from "node:os";
import type {
	Prepare200Response,
	PrepareDefaultResponse,
	PrintedLine,
	StatusDefaultResponse,
} from "../../generated/client/review-tool.g.ts";
import type {
	Ack200Response,
	AckDefaultResponse,
	Define200Response,
	DefineDefaultResponse,
	Instructions200Response,
	InstructionsDefaultResponse,
	Page200Response,
	PageDefaultResponse,
	ReportDefaultResponse,
	Rules200Response,
	RulesDefaultResponse,
	UsageLine,
} from "../../generated/client/review-tool-probe.g.ts";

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

type Answer =
	| Prepare200Response
	| PrepareDefaultResponse
	| StatusDefaultResponse
	| Instructions200Response
	| InstructionsDefaultResponse
	| Ack200Response
	| AckDefaultResponse
	| Rules200Response
	| RulesDefaultResponse
	| Define200Response
	| DefineDefaultResponse
	| Page200Response
	| PageDefaultResponse
	| ReportDefaultResponse
	| HelpAnswer;

const operationsIn = ({ paths }: ClientDocument): readonly Described[] =>
	Object.values(paths).flatMap((methods): readonly Described[] =>
		Object.values(methods),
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
	JSON.stringify(answer).concat(EOL);

export type { Answer };
export { answerLine, helpAnswer };
