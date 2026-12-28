import { Effect } from "effect";
import { z } from "zod";
import type {
	CommandArgument,
	CommandName,
} from "../../generated/client/review-tool.g.ts";

type Arguments = readonly CommandArgument[];

class InvalidArguments extends Error {}

const invalid = (): Error => new InvalidArguments();

const formatParseError = (err: Error): Error => {
	if (err.cause instanceof z.ZodError) {
		return new Error(z.prettifyError(err.cause));
	}
	return err;
};

const parsedBy = <Shape>(
	shape: z.ZodType<Shape>,
	given:
		| Readonly<Record<CommandName, CommandArgument | undefined>>
		| Arguments
		| CommandName
		| undefined,
): Effect.Effect<Shape, Error> =>
	Effect.try((): Shape => shape.parse(given)).pipe(
		Effect.mapError(formatParseError),
	);

const namedBy = <Shape>(
	shape: z.ZodType<Shape> & {
		readonly shape: object;
	},
	given: Arguments,
): Effect.Effect<Shape, Error> =>
	Effect.succeed(Object.keys(shape.shape)).pipe(
		Effect.filterOrFail(
			(names: Arguments) => names.length === given.length,
			invalid,
		),
		Effect.flatMap(
			(names: Arguments): Effect.Effect<Shape, Error> =>
				parsedBy(
					shape,
					Object.fromEntries(
						names.map((name: CommandName, index) => [name, given[index]]),
					),
				),
		),
	);

const parseJsonArgument = (
	text: CommandArgument,
): Effect.Effect<
	Readonly<Record<CommandName, CommandArgument | undefined>>,
	Error
> => Effect.try(() => JSON.parse(text));

const jsonParsedBy = <Shape>(
	shape: z.ZodType<Shape>,
	given: Arguments,
): Effect.Effect<Shape, Error> =>
	Effect.succeed(given).pipe(
		Effect.filterOrFail((items: Arguments) => items.length === 1, invalid),
		Effect.flatMap(([text]: Arguments) =>
			Effect.fromNullishOr(text).pipe(Effect.mapError(invalid)),
		),
		Effect.flatMap(parseJsonArgument),
		Effect.flatMap((value) => parsedBy(shape, value)),
	);

export type { CommandName } from "../../generated/client/review-tool.g.ts";
export type { Arguments };
export { jsonParsedBy, namedBy, parsedBy };
