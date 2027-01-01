import { Effect } from "effect";
import {
	CommandArgument,
	CommandName,
} from "../../generated/client/review-tool.g.ts";
import type { Answer } from "./answer.ts";
import { type Arguments, parsedBy } from "./parsing.ts";

interface CommandTarget {
	readonly dispatch: (
		name: CommandName,
		commandArguments: Arguments,
	) => Effect.Effect<Answer, Answer>;
}

class CommandLine {
	private readonly commandName: CommandName;
	private readonly args: Arguments;

	private constructor(commandName: CommandName, args: Arguments) {
		this.commandName = commandName;
		this.args = Object.freeze([...args]);
		Object.freeze(this);
	}

	static from(given: Arguments): Effect.Effect<CommandLine, Error> {
		const [head, ...rest] = given;
		return parsedBy(CommandName, head).pipe(
			Effect.flatMap((validName: CommandName) =>
				Effect.all(
					rest.map((arg: CommandArgument) => parsedBy(CommandArgument, arg)),
				).pipe(
					Effect.map(
						(validArgs: Arguments): CommandLine =>
							new CommandLine(validName, validArgs),
					),
				),
			),
		);
	}

	dispatchTo(target: CommandTarget): Effect.Effect<Answer, Answer> {
		return target.dispatch(this.commandName, this.args);
	}
}

const commandLineOf = (given: Arguments): Effect.Effect<CommandLine, Error> =>
	CommandLine.from(given);

export type { CommandTarget };
export { CommandLine, commandLineOf };
