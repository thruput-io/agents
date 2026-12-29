import { Effect } from "effect";
import { decode as decodeDispatch } from "../../codecs/main/dispatch-request.ts";
import { decode as decodePrepare } from "../../codecs/main/prepare-request.ts";
import { decode as decodeStatus } from "../../codecs/main/status-request.ts";
import { decode as decodeAck } from "../../codecs/sub/ack-request.ts";
import { decode as decodeContext } from "../../codecs/sub/context-request.ts";
import { decode as decodeDefine } from "../../codecs/sub/define-request.ts";
import { decode as decodeInstructions } from "../../codecs/sub/instructions-request.ts";
import { decode as decodePage } from "../../codecs/sub/page-request.ts";
import { decode as decodeReport } from "../../codecs/sub/report-request.ts";
import { decode as decodeRules } from "../../codecs/sub/rules-request.ts";
import type {
	AcknowledgementSentence,
	ContextSelection,
	Forward,
	NotValid,
	Probe,
	ReportRequest,
	Session,
	Term,
	WorkdirFailed,
} from "../../domain/index.ts";
import {
	CommandArgument,
	CommandName,
	DispatchBody,
	PrepareBody,
	type SpawnSpec,
	StatusBody,
} from "../../generated/client/review-tool.g.ts";
import {
	AckBody,
	ContextBody,
	DefineBody,
	InstructionsBody,
	PageBody,
	ReportBody,
	RulesBody,
} from "../../generated/client/review-tool-probe.g.ts";
import {
	type Arguments,
	jsonRequest,
	namedRequest,
	parsedBy,
} from "./parsing.ts";
import type { ProbeHandle } from "./probe-handle.ts";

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
): Effect.Effect<readonly [Session, SpawnSpec], NotValid | WorkdirFailed> =>
	jsonRequest(PrepareBody, decodePrepare, commandArguments);

const dispatchCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<readonly [Session, ContextSelection, SpawnSpec], NotValid> =>
	jsonRequest(DispatchBody, decodeDispatch, commandArguments);

const statusCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<Session, NotValid> =>
	namedRequest(StatusBody, decodeStatus, commandArguments);

const instructionsCommandOf = (
	probeHandle: ProbeHandle,
): Effect.Effect<readonly [Probe, Session], NotValid> =>
	namedRequest(InstructionsBody, decodeInstructions, [probeHandle.toArg()]);

const rulesCommandOf = (
	probeHandle: ProbeHandle,
): Effect.Effect<readonly [Probe, Session], NotValid> =>
	namedRequest(RulesBody, decodeRules, [probeHandle.toArg()]);

const contextCommandOf = (
	probeHandle: ProbeHandle,
): Effect.Effect<Session, NotValid> =>
	namedRequest(ContextBody, decodeContext, [probeHandle.toArg()]);

const pageCommandOf = (
	probeHandle: ProbeHandle,
	commandArguments: Arguments,
): Effect.Effect<
	readonly [readonly [Probe, Session], readonly Forward[]],
	NotValid
> =>
	namedRequest(PageBody, decodePage, [
		probeHandle.toArg(),
		...commandArguments,
	]);

const defineCommandOf = (
	probeHandle: ProbeHandle,
	commandArguments: Arguments,
): Effect.Effect<readonly [readonly [Probe, Session], Term], NotValid> =>
	namedRequest(DefineBody, decodeDefine, [
		probeHandle.toArg(),
		...commandArguments,
	]);

const ackCommandOf = (
	probeHandle: ProbeHandle,
	commandArguments: Arguments,
): Effect.Effect<
	readonly [
		readonly [Probe, Session],
		Effect.Effect<AcknowledgementSentence, NotValid>,
	],
	NotValid
> =>
	namedRequest(AckBody, decodeAck, [probeHandle.toArg(), ...commandArguments]);

const reportCommandOf = (
	probeHandle: ProbeHandle,
	commandArguments: Arguments,
): Effect.Effect<
	readonly [readonly [Probe, Session], ReportRequest],
	NotValid
> =>
	Effect.all([
		instructionsCommandOf(probeHandle),
		jsonRequest(ReportBody, decodeReport, commandArguments),
	]);

export type { Arguments } from "./parsing.ts";
export type { CommandLine };
export {
	ackCommandOf,
	commandLineOf,
	contextCommandOf,
	defineCommandOf,
	dispatchCommandOf,
	instructionsCommandOf,
	pageCommandOf,
	prepareCommandOf,
	reportCommandOf,
	rulesCommandOf,
	statusCommandOf,
};
