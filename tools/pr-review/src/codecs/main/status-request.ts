import { Effect } from "effect";
import type { z } from "zod";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { NotValid } from "../../domain/errors.ts";
import { StatusBody } from "../../generated/client/review-tool.g.ts";

const decode = (
	raw: Effect.Effect<z.output<typeof StatusBody>, Error>,
): Effect.Effect<DirectoryPath, NotValid> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.flatMap((parsed: z.output<typeof StatusBody>) =>
			DirectoryPath.from(StatusBody.decode(parsed).session),
		),
	);

export { decode };
