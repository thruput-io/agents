import { Effect } from "effect";
import { decode as decodePrepare } from "../../codecs/main/prepare-request.ts";
import { decode as decodeStatus } from "../../codecs/main/status-request.ts";
import { decode as decodeAck } from "../../codecs/sub/ack-request.ts";
import { decode as decodeDefine } from "../../codecs/sub/define-request.ts";
import { decode as decodeInstructions } from "../../codecs/sub/instructions-request.ts";
import { decode as decodePage } from "../../codecs/sub/page-request.ts";
import { decode as decodeReport } from "../../codecs/sub/report-request.ts";
import { decode as decodeRules } from "../../codecs/sub/rules-request.ts";
import type {
	AcknowledgementSentence,
	Forward,
	NotValid,
	Probe,
	SpawnTemplate,
	TargetUrl,
	Term,
	Verdict,
	WorkdirFailed,
} from "../../domain/index.ts";
import {
	CommandArgument,
	CommandName,
	PrepareBody,
	StatusBody,
} from "../../generated/client/review-tool.g.ts";
import {
	AckBody,
	DefineBody,
	InstructionsBody,
	PageBody,
	ReportBody,
	RulesBody,
} from "../../generated/client/review-tool-probe.g.ts";
import { type Arguments, jsonParsedBy, namedBy, parsedBy } from "./parsing.ts";

interface CommandLine {
	readonly name: CommandName;
	readonly commandArguments: Arguments;
}

const commandLineOf = (given: Arguments): Effect.Effect<CommandLine, Error> => {
	const [name, ...commandArguments] = given;
	return parsedBy(CommandName, name).pipe(
		Effect.flatMap((validName: CommandName) =>
			Effect.all(
				commandArguments.map((arg) => parsedBy(CommandArgument, arg)),
			).pipe(
				Effect.map(
					(validArgs: readonly CommandArgument[]): CommandLine => ({
						name: validName,
						commandArguments: validArgs,
					}),
				),
			),
		),
	);
};

const prepareCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<
	readonly [TargetUrl, string, SpawnTemplate],
	NotValid | WorkdirFailed
> => decodePrepare(jsonParsedBy(PrepareBody, commandArguments));

const statusCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<string, NotValid> =>
	decodeStatus(namedBy(StatusBody, commandArguments));

const instructionsCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<readonly [Probe, string], NotValid> =>
	decodeInstructions(namedBy(InstructionsBody, commandArguments));

const rulesCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<readonly [Probe, string], NotValid> =>
	decodeRules(namedBy(RulesBody, commandArguments));

const pageCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<
	readonly [readonly [Probe, string], readonly Forward[]],
	NotValid
> => decodePage(namedBy(PageBody, commandArguments));

const defineCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<readonly [readonly [Probe, string], Term], NotValid> =>
	decodeDefine(namedBy(DefineBody, commandArguments));

const ackCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<
	readonly [
		readonly [Probe, string],
		Effect.Effect<AcknowledgementSentence, NotValid>,
	],
	NotValid
> => decodeAck(namedBy(AckBody, commandArguments));

const reportCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<readonly [readonly [Probe, string], Verdict], NotValid> =>
	decodeReport(jsonParsedBy(ReportBody, commandArguments));

export type { Arguments } from "./parsing.ts";
export type { CommandLine };
export {
	ackCommandOf,
	commandLineOf,
	defineCommandOf,
	instructionsCommandOf,
	pageCommandOf,
	prepareCommandOf,
	reportCommandOf,
	rulesCommandOf,
	statusCommandOf,
};
