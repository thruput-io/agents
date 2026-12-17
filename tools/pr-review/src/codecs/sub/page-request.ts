import { Effect } from "effect";
import type { z } from "zod";
import type { DirectoryPath } from "../../domain/directory-path.ts";
import { NotValid } from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import { PageBody } from "../../generated/client/review-tool-probe.g.ts";
import type { ProbeId } from "../../generated/domain/domain.g.ts";
import { decode as decodeProbe } from "./instructions-request.ts";

const stepsTo = (page: z.output<typeof PageBody>["page"]): readonly Forward[] =>
	Array.from({ length: Number(page) }, (): Forward => Forward.create());

const decode = (
	raw: Effect.Effect<z.output<typeof PageBody>, Error>,
): Effect.Effect<
	readonly [readonly [ProbeId, DirectoryPath], readonly Forward[]],
	NotValid
> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.map((parsed: z.output<typeof PageBody>) => PageBody.decode(parsed)),
		Effect.flatMap(({ probe, page }: z.output<typeof PageBody>) =>
			decodeProbe(Effect.succeed({ probe })).pipe(
				Effect.map(
					(
						decoded: readonly [ProbeId, DirectoryPath],
					): readonly [
						readonly [ProbeId, DirectoryPath],
						readonly Forward[],
					] => [decoded, stepsTo(page)],
				),
			),
		),
	);

export { decode };
