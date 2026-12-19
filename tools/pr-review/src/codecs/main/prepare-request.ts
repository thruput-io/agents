import { Effect } from "effect";
import type { z } from "zod";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { NotValid } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { PrepareBody } from "../../generated/client/review-tool.g.ts";

const buildPrepared = (
	parsed: z.output<typeof PrepareBody>,
): Effect.Effect<
	readonly [TargetUrl, DirectoryPath, z.output<typeof PrepareBody.shape.spawn>],
	NotValid
> => {
	const { url, workdir, spawn } = PrepareBody.decode(parsed);
	const [bin] = spawn.template;
	if (bin === undefined || bin.length === 0) {
		return Effect.fail(NotValid);
	}
	return DirectoryPath.from(workdir).pipe(
		Effect.map((dir) => [TargetUrl.of(url), dir, spawn] as const),
	);
};

const decode = (
	raw: Effect.Effect<z.output<typeof PrepareBody>, Error>,
): Effect.Effect<
	readonly [TargetUrl, DirectoryPath, z.output<typeof PrepareBody.shape.spawn>],
	NotValid
> =>
	raw.pipe(
		Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		Effect.flatMap(buildPrepared),
	);

export { decode };
