import { Effect } from "effect";
import type { z } from "zod";
import type { DirectoryPath } from "../../domain/directory-path.ts";
import { NotValid } from "../../domain/errors.ts";
import { RulesBody } from "../../generated/client/review-tool-probe.g.ts";
import type { ProbeId } from "../../generated/domain/domain.g.ts";
import { decode as decodeProbe } from "./instructions-request.ts";

const decode = (
	raw: Effect.Effect<z.output<typeof RulesBody>, Error>,
): Effect.Effect<readonly [ProbeId, DirectoryPath], NotValid> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.flatMap((parsed: z.output<typeof RulesBody>) =>
			decodeProbe(Effect.succeed({ probe: RulesBody.decode(parsed).probe })),
		),
	);

export { decode };
