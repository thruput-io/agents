import { Effect } from "effect";
import type { z } from "zod";
import { NotValid, type WorkdirFailed } from "../../domain/errors.ts";
import type { Session } from "../../domain/session.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { WritableWorkspaceDirectory } from "../../domain/writable-workspace-directory.ts";
import { PrepareBody } from "../../generated/client/review-tool.g.ts";

const buildPrepared = (
	parsed: z.output<typeof PrepareBody>,
): Effect.Effect<
	readonly [Session, z.output<typeof PrepareBody.shape.spawn>],
	NotValid | WorkdirFailed
> => {
	const { url, workdir, spawn } = PrepareBody.decode(parsed);
	return WritableWorkspaceDirectory.from(workdir).pipe(
		Effect.map((ws) => [ws.sessionDir(TargetUrl.of(url)), spawn] as const),
	);
};

const decode = (
	raw: Effect.Effect<z.output<typeof PrepareBody>, Error>,
): Effect.Effect<
	readonly [Session, z.output<typeof PrepareBody.shape.spawn>],
	NotValid | WorkdirFailed
> =>
	raw.pipe(
		Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		Effect.flatMap(buildPrepared),
	);

export { decode };
