import { Effect } from "effect";
import type { z } from "zod";
import { NotValid } from "../../domain/errors.ts";
import type { Session } from "../../domain/session.ts";
import { Term } from "../../domain/term.ts";
import { DefineBody } from "../../generated/client/review-tool-probe.g.ts";
import type { ProbeId } from "../../generated/domain/domain.g.ts";
import { decode as decodeProbe } from "./instructions-request.ts";

const invalid = (): NotValid => NotValid;

const decode = (
	raw: Effect.Effect<z.output<typeof DefineBody>, Error>,
): Effect.Effect<readonly [readonly [ProbeId, Session], Term], NotValid> =>
	raw.pipe(
		Effect.mapError(invalid),
		Effect.flatMap((parsed: z.output<typeof DefineBody>) =>
			Effect.try({ try: () => DefineBody.decode(parsed), catch: invalid }),
		),
		Effect.flatMap(({ probe, term }) =>
			Effect.all([decodeProbe(Effect.succeed({ probe })), Term.from(term)]),
		),
	);

export { decode };
