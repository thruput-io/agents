import { Effect } from "effect";
import type { z } from "zod";
import { NotValid } from "../../domain/errors.ts";
import type { Session } from "../../domain/session.ts";
import { RulesBody } from "../../generated/client/review-tool-probe.g.ts";
import type { ProbeId } from "../../generated/domain/domain.g.ts";
import { decode as decodeProbe } from "./instructions-request.ts";

const decode = (
	raw: Effect.Effect<z.output<typeof RulesBody>, Error>,
): Effect.Effect<readonly [ProbeId, Session], NotValid> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.flatMap((parsed: z.output<typeof RulesBody>) =>
			decodeProbe(Effect.succeed({ probe: RulesBody.decode(parsed).probe })),
		),
	);

export { decode };
