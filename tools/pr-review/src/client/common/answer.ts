import { Match } from "effect";
import { z } from "zod";
import { AlreadyReviewed } from "../../domain/already-reviewed.ts";
import { HostError } from "../../domain/host-error.ts";
import { Instructions } from "../../domain/instructions.ts";
import { NoPage } from "../../domain/no-page.ts";
import { NoReview } from "../../domain/no-review.ts";
import { NotAcknowledged } from "../../domain/not-acknowledged.ts";
import { NotAssigned } from "../../domain/not-assigned.ts";
import { NotDefined } from "../../domain/not-defined.ts";
import { NotStarted } from "../../domain/not-started.ts";
import { NotValid } from "../../domain/not-valid.ts";
import { Refused } from "../../domain/refused.ts";
import { TooLarge } from "../../domain/too-large.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import {
	PrepareDefaultResponse,
	Status200Response,
} from "../../generated/perimeters/review-tool.g.ts";
import {
	Ack200Response,
	AckDefaultResponse,
	Define200Response,
	Instructions200Response,
	Rules200Response,
} from "../../generated/perimeters/review-tool-probe.g.ts";
import {
	type Defined,
	instructionsAnswer,
	type Paged,
	type Rules,
	type Standing,
	type Told,
} from "../../perimeters/answer.ts";

const Help = z.object({
	description: z.string(),
	commands: z.record(z.string(), z.string()),
});

type Refusal = z.infer<typeof PrepareDefaultResponse>;
type NotReady = z.infer<typeof AckDefaultResponse>;
type Status = z.infer<typeof Status200Response>;
type Help = z.infer<typeof Help>;

interface Described {
	readonly operationId: string;
	readonly description: string;
}

interface ClientDocument {
	readonly info: { readonly description: string };
	readonly paths: Readonly<Record<string, Readonly<Record<string, Described>>>>;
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
	| Help;

type Failure =
	| NotValid
	| UnknownFormat
	| AlreadyReviewed
	| TooLarge
	| Refused
	| HostError
	| NotStarted
	| NoReview
	| NotDefined
	| NotAssigned
	| NoPage
	| NotAcknowledged
	| WorkdirFailed;

interface Kind<Value> {
	readonly prototype: Value;
	[Symbol.hasInstance]: (value: object) => boolean;
}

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

const AnswerJson = z.codec(z.string(), AnswerShape, {
	decode: (text: string): z.input<typeof AnswerShape> => JSON.parse(text),
	encode: (value: z.input<typeof AnswerShape>): string => JSON.stringify(value),
});

const a =
	<Value extends object>(kind: Kind<Value>) =>
	(value: object): value is Value =>
		value instanceof kind;

const usageIn = ({ paths }: ClientDocument): string[] =>
	Object.values(paths)
		.flatMap((methods): readonly Described[] => Object.values(methods))
		.map(({ description }: Described): string => description);

const helpAnswer = ({ info, paths }: ClientDocument): Help => ({
	description: info.description,
	commands: Object.fromEntries(
		Object.values(paths)
			.flatMap((methods): readonly Described[] => Object.values(methods))
			.map(({ operationId, description }: Described) => [
				operationId,
				description,
			]),
	),
});

const failureAnswer: (failure: Failure) => Refusal = Match.type<Failure>().pipe(
	Match.when(a(NotValid), (): Refusal => ({ failure: "not-valid" })),
	Match.when(a(UnknownFormat), (): Refusal => ({ failure: "unknown-format" })),
	Match.when(
		a(AlreadyReviewed),
		(): Refusal => ({ failure: "already-reviewed" }),
	),
	Match.when(a(TooLarge), (): Refusal => ({ failure: "too-large" })),
	Match.when(a(Refused), (): Refusal => ({ failure: "refused" })),
	Match.when(a(HostError), (): Refusal => ({ failure: "host-error" })),
	Match.when(a(NotStarted), (): Refusal => ({ failure: "not-started" })),
	Match.when(a(NoReview), (): Refusal => ({ failure: "no-review" })),
	Match.when(a(NotDefined), (): Refusal => ({ failure: "not-defined" })),
	Match.when(a(NotAssigned), (): Refusal => ({ failure: "not-assigned" })),
	Match.when(a(NoPage), (): Refusal => ({ failure: "no-page" })),
	Match.when(
		a(NotAcknowledged),
		(): Refusal => ({ failure: "not-acknowledged" }),
	),
	Match.when(a(WorkdirFailed), (): Refusal => ({ failure: "workdir-failed" })),
	Match.exhaustive,
);

const isInstructions = (
	refused: Instructions | Failure,
): refused is Instructions => refused instanceof Instructions;

const isFailure = (refused: Instructions | Failure): refused is Failure =>
	!isInstructions(refused);

const notReadyAnswer: (refused: Instructions | Failure) => NotReady =
	Match.type<Instructions | Failure>().pipe(
		Match.when(isInstructions, instructionsAnswer),
		Match.when(isFailure, failureAnswer),
		Match.exhaustive,
	);

const answerLine = (answer: Answer): string => `${AnswerJson.encode(answer)}\n`;

export type { Answer };
export { answerLine, failureAnswer, helpAnswer, notReadyAnswer, usageIn };
