import { Effect } from "effect";
import type { z } from "zod";
import { notValid as invalid } from "../../codecs/main/status-response.ts";
import type { NotValid } from "../../domain/index.ts";
import type {
	CommandArgument,
	CommandName,
} from "../../generated/client/cli-io.g.ts";

type Arguments = readonly CommandArgument[];

const notValid = (): NotValid => invalid();

const parsedBy = <Shape>(
	shape: z.ZodType<Shape>,
	given: Readonly<Record<CommandName, CommandArgument | undefined>> | Arguments,
): Effect.Effect<Shape, NotValid> =>
	Effect.try({ try: (): Shape => shape.parse(given), catch: notValid });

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

const parseJsonArgument = (
	text: CommandArgument,
): Effect.Effect<
	Readonly<Record<CommandName, CommandArgument | undefined>>,
	NotValid
> => Effect.try({ try: () => JSON.parse(text), catch: notValid });

const jsonParsedBy = <Shape>(
	shape: z.ZodType<Shape>,
	given: Arguments,
): Effect.Effect<Shape, NotValid> =>
	Effect.succeed(given).pipe(
		Effect.filterOrFail((items: Arguments) => items.length === 1, notValid),
		Effect.flatMap(([text]: Arguments) =>
			Effect.fromNullishOr(text).pipe(Effect.mapError(notValid)),
		),
		Effect.flatMap(parseJsonArgument),
		Effect.flatMap((value) => parsedBy(shape, value)),
	);

export type { CommandName } from "../../generated/client/cli-io.g.ts";
export type { Arguments };
export { jsonParsedBy, namedBy, parsedBy };
