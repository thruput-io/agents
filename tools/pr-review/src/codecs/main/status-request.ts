import { isAbsolute } from "node:path";
import { Effect } from "effect";
import type { z } from "zod";
import { NotValid } from "../../domain/errors.ts";
import { StatusBody } from "../../generated/client/review-tool.g.ts";

const decode = (
	raw: Effect.Effect<z.output<typeof StatusBody>, Error>,
): Effect.Effect<z.output<typeof StatusBody.shape.session>, NotValid> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.flatMap((parsed: z.output<typeof StatusBody>) => {
			const { session } = StatusBody.decode(parsed);

			if (!isAbsolute(session)) {
				return Effect.fail(NotValid);
			}

			return Effect.succeed(session);
		}),
	);

export { decode };
