import { Effect } from "effect";
import { z } from "zod";
import {
	back,
	decodeAcknowledgement,
	decodeProbe,
	decodeVerdict,
	forward,
} from "../../codecs/domain-codecs.ts";
import {
	decodeAskedSession,
	decodePrepare,
	type Preparing,
} from "../../codecs/session.ts";
import { decodeTerm } from "../../codecs/term.ts";
import type { Acknowledgement } from "../../domain/acknowledgement.ts";
import type { Back } from "../../domain/back.ts";
import type { Forward } from "../../domain/forward.ts";
import type { NotValid } from "../../domain/not-valid.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Session } from "../../domain/session.ts";
import type { Term } from "../../domain/term.ts";
import type { Verdict } from "../../domain/verdict.ts";
import type { WorkdirFailed } from "../../domain/workdir-failed.ts";
import { CommandArgument } from "../../generated/codecs/command-argument.g.ts";
import { CommandName } from "../../generated/codecs/command-name.g.ts";
import {
	PrepareBody,
	StatusBody,
} from "../../generated/codecs/review-tool.g.ts";
import {
	AckBody,
	DefineBody,
	InstructionsBody,
	NextBody,
	PrevBody,
	ReportBody,
	RulesBody,
} from "../../generated/codecs/review-tool-probe.g.ts";
import { type Arguments, decoded, namedBy, parsedBy } from "./parsing.ts";

interface CommandLine {
	readonly name: CommandName;
	readonly commandArguments: Arguments;
}

interface DefineCommand {
	readonly probe: Probe;
	readonly term: Term;
}

interface TurnCommand<Turn extends Forward | Back> {
	readonly probe: Probe;
	readonly turn: Turn;
}

interface AckCommand {
	readonly probe: Probe;
	readonly sent: Effect.Effect<Acknowledgement, NotValid>;
}

interface ReportCommand {
	readonly probe: Probe;
	readonly verdict: Verdict;
}

const CommandLineShape = z.tuple([CommandName]).rest(CommandArgument);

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
		Effect.flatMap(
			(
				params,
			): Effect.Effect<Effect.Effect<Preparing, WorkdirFailed>, NotValid> =>
				decoded(decodePrepare, params),
		),
		Effect.flatten,
	);

const statusCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<Session, NotValid> =>
	namedBy(StatusBody, commandArguments).pipe(
		Effect.flatMap(
			(params): Effect.Effect<Session, NotValid> =>
				decoded(decodeAskedSession, params),
		),
	);

const probeCommandBy =
	(shape: typeof RulesBody) =>
	(commandArguments: Arguments): Effect.Effect<Probe, NotValid> =>
		namedBy(shape, commandArguments).pipe(
			Effect.flatMap(
				({ probe }): Effect.Effect<Probe, NotValid> =>
					decoded(decodeProbe, probe),
			),
		);

const instructionsCommandOf = probeCommandBy(InstructionsBody);
const rulesCommandOf = probeCommandBy(RulesBody);

const nextCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<TurnCommand<Forward>, NotValid> =>
	Effect.all({
		probe: probeCommandBy(NextBody)(commandArguments),
		turn: Effect.succeed(forward()),
	});

const prevCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<TurnCommand<Back>, NotValid> =>
	Effect.all({
		probe: probeCommandBy(PrevBody)(commandArguments),
		turn: Effect.succeed(back()),
	});

const defineCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<DefineCommand, NotValid> =>
	namedBy(DefineBody, commandArguments).pipe(
		Effect.flatMap(
			({ probe, term }): Effect.Effect<DefineCommand, NotValid> =>
				Effect.all({
					probe: decoded(decodeProbe, probe),
					term: decoded(decodeTerm, term),
				}),
		),
	);

const ackCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<AckCommand, NotValid> =>
	namedBy(AckBody, commandArguments).pipe(
		Effect.flatMap(
			({ probe, acknowledgement: sent }): Effect.Effect<AckCommand, NotValid> =>
				Effect.map(
					decoded(decodeProbe, probe),
					(holder: Probe): AckCommand => ({
						probe: holder,
						sent: decoded(decodeAcknowledgement, sent),
					}),
				),
		),
	);

const reportCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<ReportCommand, NotValid> =>
	namedBy(ReportBody, commandArguments).pipe(
		Effect.flatMap(
			({ probe, rule }): Effect.Effect<ReportCommand, NotValid> =>
				Effect.all({
					probe: decoded(decodeProbe, probe),
					verdict: decoded(decodeVerdict, rule),
				}),
		),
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
