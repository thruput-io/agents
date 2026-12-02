import { Effect } from "effect";
import type { z } from "zod";
import { notValid as invalid } from "../../codecs/failure-answer.ts";
import type { NotValid } from "../../domain/not-valid.ts";
import type { CommandArgument } from "../../generated/client/command-argument.g.ts";
import type { CommandName } from "../../generated/client/command-name.g.ts";

type Arguments = readonly CommandArgument[];

interface Decoding<Input, Value> {
	readonly decode: (input: Input) => Value;
}

const notValid = (): NotValid => invalid();

const parsedBy = <Shape>(
	shape: z.ZodType<Shape>,
	given: Readonly<Record<CommandName, CommandArgument | undefined>> | Arguments,
): Effect.Effect<Shape, NotValid> =>
	Effect.try({ try: (): Shape => shape.parse(given), catch: notValid });

const decoded = <Input, Value>(
	codec: Decoding<Input, Value>,
	input: Input,
): Effect.Effect<Value, NotValid> =>
	Effect.try({ try: (): Value => codec.decode(input), catch: notValid });

const namedBy = <Shape>(
	shape: z.ZodType<Shape> & {
		readonly shape: object;
	},
	given: Arguments,
): Effect.Effect<Shape, NotValid> =>
	Effect.succeed(Object.keys(shape.shape)).pipe(
		Effect.filterOrFail(
			(names: Arguments) => names.length === given.length,
			notValid,
		),
		Effect.flatMap(
			(names: Arguments): Effect.Effect<Shape, NotValid> =>
				parsedBy(
					shape,
					Object.fromEntries(
						names.map((name: CommandName, index) => [name, given[index]]),
					),
				),
		),
	);

export type { CommandName } from "../../generated/client/command-name.g.ts";
export type { Arguments };
export { decoded, namedBy, parsedBy };
