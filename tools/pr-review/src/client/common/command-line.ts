import { Effect } from "effect";
import { z } from "zod";
import { decodePrepareRequest } from "../../codecs/main/prepare-request.ts";
import { decodeStatusRequest } from "../../codecs/main/status-request.ts";
import { decodeAckRequest } from "../../codecs/sub/ack-request.ts";
import { decodeDefineRequest } from "../../codecs/sub/define-request.ts";
import { decodeInstructionsRequest } from "../../codecs/sub/instructions-request.ts";
import { decodeNextRequest } from "../../codecs/sub/next-request.ts";
import { decodePrevRequest } from "../../codecs/sub/prev-request.ts";
import { decodeReportRequest } from "../../codecs/sub/report-request.ts";
import { decodeRulesRequest } from "../../codecs/sub/rules-request.ts";
import type {
	Acknowledgement,
	Back,
	Forward,
	NotValid,
	Probe,
	Session,
	TargetUrl,
	Term,
	Verdict,
	Workdir,
	WorkdirFailed,
} from "../../domain/index.ts";
import type { CommandName } from "../../generated/client/cli-io.g.ts";
import {
	PrepareBody,
	StatusBody,
} from "../../generated/client/review-tool.g.ts";
import {
	AckBody,
	DefineBody,
	InstructionsBody,
	NextBody,
	PrevBody,
	ReportBody,
	RulesBody,
} from "../../generated/client/review-tool-probe.g.ts";
import { type Arguments, jsonParsedBy, namedBy, parsedBy } from "./parsing.ts";

interface CommandLine {
	readonly name: CommandName;
	readonly commandArguments: Arguments;
}

interface Preparing {
	readonly url: TargetUrl;
	readonly workdir: Workdir;
}

interface AckCommand {
	readonly probe: Probe;
	readonly sent: Effect.Effect<Acknowledgement, NotValid>;
}

interface DefineCommand {
	readonly probe: Probe;
	readonly term: Term;
}

interface TurnCommand<Turn extends Forward | Back> {
	readonly probe: Probe;
	readonly turn: Turn;
}

interface ReportCommand {
	readonly probe: Probe;
	readonly verdict: Verdict;
}

const CommandLineShape = z
	.tuple([InstructionsBody.shape.probe])
	.rest(InstructionsBody.shape.probe);

const commandLineOf = (
	given: Arguments,
): Effect.Effect<CommandLine, NotValid> =>
	parsedBy(CommandLineShape, given).pipe(
		Effect.map(
			([name, ...commandArguments]): CommandLine => ({
				name,
				commandArguments,
			}),
		),
	);

const prepareCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<Preparing, NotValid | WorkdirFailed> =>
	namedBy(PrepareBody, commandArguments).pipe(
		Effect.flatMap(decodePrepareRequest),
	);

const statusCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<Session, NotValid> =>
	namedBy(StatusBody, commandArguments).pipe(
		Effect.flatMap(decodeStatusRequest),
	);

const instructionsCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<Probe, NotValid> =>
	namedBy(InstructionsBody, commandArguments).pipe(
		Effect.flatMap(decodeInstructionsRequest),
	);

const rulesCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<Probe, NotValid> =>
	namedBy(RulesBody, commandArguments).pipe(Effect.flatMap(decodeRulesRequest));

const nextCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<TurnCommand<Forward>, NotValid> =>
	namedBy(NextBody, commandArguments).pipe(Effect.flatMap(decodeNextRequest));

const prevCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<TurnCommand<Back>, NotValid> =>
	namedBy(PrevBody, commandArguments).pipe(Effect.flatMap(decodePrevRequest));

const defineCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<DefineCommand, NotValid> =>
	namedBy(DefineBody, commandArguments).pipe(
		Effect.flatMap(decodeDefineRequest),
	);

const ackCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<AckCommand, NotValid> =>
	namedBy(AckBody, commandArguments).pipe(Effect.flatMap(decodeAckRequest));

const reportCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<ReportCommand, NotValid> =>
	jsonParsedBy(ReportBody, commandArguments).pipe(
		Effect.flatMap(decodeReportRequest),
	);

export type { Arguments } from "./parsing.ts";
export type { CommandLine };
export {
	ackCommandOf,
	commandLineOf,
	defineCommandOf,
	instructionsCommandOf,
	nextCommandOf,
	prepareCommandOf,
	prevCommandOf,
	reportCommandOf,
	rulesCommandOf,
	statusCommandOf,
};
