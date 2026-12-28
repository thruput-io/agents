import { Effect } from "effect";
import type { z } from "zod";
import { NotValid } from "../../domain/errors.ts";
import { Session } from "../../domain/session.ts";
import { StatusBody } from "../../generated/client/review-tool.g.ts";

const decode = (
	raw: Effect.Effect<z.output<typeof StatusBody>, Error>,
): Effect.Effect<Session, NotValid> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.flatMap((parsed: z.output<typeof StatusBody>) =>
			Session.from(StatusBody.decode(parsed).session),
		),
	);

export { decode };
