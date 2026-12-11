import { Buffer } from "node:buffer";
import { isAbsolute } from "node:path";
import { Effect } from "effect";
import type { z } from "zod";
import { NotValid } from "../../domain/errors.ts";
import { InstructionsBody } from "../../generated/client/review-tool-probe.g.ts";
import { ProbeId } from "../../generated/domain/domain.g.ts";

const decode = (
	raw: Effect.Effect<z.output<typeof InstructionsBody>, Error>,
): Effect.Effect<readonly [ProbeId, string], NotValid> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.flatMap((parsed: z.output<typeof InstructionsBody>) => {
			const handle = InstructionsBody.decode(parsed).probe;
			const [name = "", directory = ""] = Buffer.from(handle, "base64url")
				.toString()
				.split("\n");

			if (name.length === 0 || !isAbsolute(directory)) {
				return Effect.fail(NotValid);
			}

			return Effect.succeed([ProbeId.decode(name), directory] as const);
		}),
	);

export { decode };
