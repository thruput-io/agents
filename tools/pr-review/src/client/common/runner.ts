import { Effect } from "effect";
import {
	type PrintedLine,
	StatusDefaultResponse,
} from "../../generated/client/review-tool.g.ts";
import { type Answer, answerLine } from "./answer.ts";
import {
	type CommandLine,
	type CommandTarget,
	commandLineOf,
} from "./command-line.ts";
import type { Arguments, CommandName } from "./parsing.ts";

type ExitCode = 0 | 1;

interface Printed {
	readonly line: PrintedLine;
	readonly exitCode: ExitCode;
}

type Command = (commandArguments: Arguments) => Effect.Effect<Answer, Answer>;

type Commands = Readonly<Record<CommandName, Command>>;

const printed = (answer: Answer, exitCode: ExitCode): Printed => ({
	line: answerLine(answer),
	exitCode,
});

const invalidAnswer = (): Effect.Effect<Answer, Answer> =>
	Effect.fail(
		StatusDefaultResponse.encode({
			failure: StatusDefaultResponse.shape.failure.enum.notValid,
		}),
	);

class CommandDispatcher implements CommandTarget {
	private readonly commands: Commands;

	private constructor(commands: Commands) {
		this.commands = commands;
		Object.freeze(this);
	}

	static over(commands: Commands): CommandDispatcher {
		return new CommandDispatcher(commands);
	}

	dispatch(
		name: CommandName,
		commandArguments: Arguments,
	): Effect.Effect<Answer, Answer> {
		return Effect.fromNullishOr(this.commands[name]).pipe(
			Effect.matchEffect({
				onSuccess: (command: Command): Effect.Effect<Answer, Answer> =>
					command(commandArguments),
				onFailure: invalidAnswer,
			}),
		);
	}

	answer(commandLine: CommandLine): Effect.Effect<Answer, Answer> {
		return commandLine.dispatchTo(this);
	}
}

const answered = (
	commands: Commands,
	commandLine: CommandLine,
): Effect.Effect<Answer, Answer> =>
	CommandDispatcher.over(commands).answer(commandLine);

const run = (commands: Commands, given: Arguments): Effect.Effect<Printed> =>
	commandLineOf(given).pipe(
		Effect.matchEffect({
			onSuccess: (commandLine: CommandLine): Effect.Effect<Answer, Answer> =>
				answered(commands, commandLine),
			onFailure: invalidAnswer,
		}),
		Effect.match({
			onSuccess: (answer: Answer): Printed => printed(answer, 0),
			onFailure: (failure: Answer): Printed => printed(failure, 1),
		}),
	);

export type { Commands, Printed };
export { run };
