import { z } from "zod";
import {
	type Defined,
	type NotReady,
	NotReadyAnswerCodec,
	type Paged,
	type Rules,
	type Standing,
	type Told,
} from "../../codecs/answer.ts";
import {
	type Failure,
	FailureAnswerCodec,
	type Refusal,
} from "../../codecs/failure-answer.ts";
import type { Status } from "../../codecs/status-answer.ts";
import type { Instructions } from "../../domain/instructions.ts";
import type { PrintedLine } from "../../generated/client/printed-line.g.ts";
import {
	PrepareDefaultResponse,
	Status200Response,
} from "../../generated/client/review-tool.g.ts";
import {
	Ack200Response,
	AckDefaultResponse,
	Define200Response,
	Instructions200Response,
	Rules200Response,
} from "../../generated/client/review-tool-probe.g.ts";
import { UsageLine } from "../../generated/domain/usage-line.g.ts";

const Help = z.object({
	description: UsageLine,
	commands: z.record(UsageLine, UsageLine),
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

type Answer =
	| Status
	| Rules
	| Standing
	| Told
	| Defined
	| Paged
	| Refusal
	| NotReady
	| HelpAnswer;

const AnswerShape = z.union([
	Status200Response,
	Rules200Response,
	Ack200Response,
	Instructions200Response,
	Define200Response,
	PrepareDefaultResponse,
	AckDefaultResponse,
	Help,
]);

const AnswerJson = z.codec(UsageLine, AnswerShape, {
	decode: (text: PrintedLine): z.input<typeof AnswerShape> => JSON.parse(text),
	encode: (value: z.input<typeof AnswerShape>): PrintedLine =>
		JSON.stringify(value),
});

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

const failureAnswer = (failure: Failure): Refusal =>
	FailureAnswerCodec.encode(failure);

const notReadyAnswer = (refused: Instructions | Failure): NotReady =>
	NotReadyAnswerCodec.encode(refused);

const answerLine = (answer: Answer): PrintedLine =>
	`${AnswerJson.encode(answer)}\n`;

export type { Answer };
export { answerLine, failureAnswer, helpAnswer, notReadyAnswer, usageIn };
