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
	DirectoryPath,
	Forward,
	NotValid,
	Probe,
	TargetUrl,
	Term,
	Verdict,
} from "../../domain/index.ts";
import {
	CommandArgument,
	CommandName,
	PrepareBody,
	type SpawnSpec,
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
): Effect.Effect<readonly [TargetUrl, DirectoryPath, SpawnSpec], NotValid> =>
	decodePrepare(jsonParsedBy(PrepareBody, commandArguments));

const statusCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<DirectoryPath, NotValid> =>
	decodeStatus(namedBy(StatusBody, commandArguments));

const instructionsCommandOf = (
	probeHandle: string,
): Effect.Effect<readonly [Probe, DirectoryPath], NotValid> =>
	decodeInstructions(namedBy(InstructionsBody, [probeHandle]));

const rulesCommandOf = (
	probeHandle: string,
): Effect.Effect<readonly [Probe, DirectoryPath], NotValid> =>
	decodeRules(namedBy(RulesBody, [probeHandle]));

const pageCommandOf = (
	probeHandle: string,
	commandArguments: Arguments,
): Effect.Effect<
	readonly [readonly [Probe, DirectoryPath], readonly Forward[]],
	NotValid
> => decodePage(namedBy(PageBody, [probeHandle, ...commandArguments]));

const defineCommandOf = (
	probeHandle: string,
	commandArguments: Arguments,
): Effect.Effect<readonly [readonly [Probe, DirectoryPath], Term], NotValid> =>
	decodeDefine(namedBy(DefineBody, [probeHandle, ...commandArguments]));

const ackCommandOf = (
	probeHandle: string,
	commandArguments: Arguments,
): Effect.Effect<
	readonly [
		readonly [Probe, DirectoryPath],
		Effect.Effect<AcknowledgementSentence, NotValid>,
	],
	NotValid
> => decodeAck(namedBy(AckBody, [probeHandle, ...commandArguments]));

const reportCommandOf = (
	probeHandle: string,
	commandArguments: Arguments,
): Effect.Effect<
	readonly [readonly [Probe, DirectoryPath], Verdict],
	NotValid
> =>
	Effect.all([
		instructionsCommandOf(probeHandle),
		decodeReport(jsonParsedBy(ReportBody, commandArguments)),
	]);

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
