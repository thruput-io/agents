import { accessSync, constants, mkdirSync } from "node:fs";
import { Effect } from "effect";
import type { z } from "zod";
import { NotValid, WorkdirFailed } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { PrepareBody } from "../../generated/client/review-tool.g.ts";

const decode = (
	raw: Effect.Effect<z.output<typeof PrepareBody>, Error>,
): Effect.Effect<
	readonly [TargetUrl, z.output<typeof PrepareBody.shape.workdir>],
	NotValid | WorkdirFailed
> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.flatMap((parsed: z.output<typeof PrepareBody>) => {
			const { url, workdir } = PrepareBody.decode(parsed);
			const targetUrl = TargetUrl.of(url);

			return Effect.try({
				try: (): readonly [
					TargetUrl,
					z.output<typeof PrepareBody.shape.workdir>,
				] => {
					mkdirSync(workdir, { recursive: true });
					accessSync(workdir, constants.W_OK);

					return [targetUrl, workdir];
				},
				catch: (): WorkdirFailed => WorkdirFailed,
			});
		}),
	);

export { decode };
