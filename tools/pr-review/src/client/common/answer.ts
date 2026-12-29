import { EOL } from "node:os";
import type {
	Dispatch200Response,
	DispatchDefaultResponse,
	Prepare200Response,
	PrepareDefaultResponse,
	PrintedLine,
	StatusDefaultResponse,
} from "../../generated/client/review-tool.g.ts";
import type {
	Ack200Response,
	AckDefaultResponse,
	Context200Response,
	ContextDefaultResponse,
	Define200Response,
	DefineDefaultResponse,
	Instructions200Response,
	InstructionsDefaultResponse,
	Page200Response,
	PageDefaultResponse,
	ReportDefaultResponse,
	Rules200Response,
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
	| Dispatch200Response
	| DispatchDefaultResponse
	| StatusDefaultResponse
	| Instructions200Response
	| InstructionsDefaultResponse
	| Ack200Response
	| AckDefaultResponse
	| Context200Response
	| ContextDefaultResponse
	| Rules200Response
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
