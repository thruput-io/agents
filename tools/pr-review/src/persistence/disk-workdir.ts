import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import { WorkdirFailed } from "../domain/errors.ts";
import type { Persistence } from "../domain/persistance.ts";
import { type ProbeDir, ProbeImpl } from "../domain/probe-dir.ts";
import { TargetUrl } from "../domain/target-url.ts";
import type { ValidatedWorkdir } from "../domain/validated-workdir.ts";
import type { Workdir } from "../domain/workdir.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import { diskPersistence } from "./persistance.ts";

const REVIEW_FILE = "review.json";

const validatedAt = (
	dir: string,
	persistence: Persistence,
): ValidatedWorkdir => {
	const reviewFile = pathToFileURL(join(dir, REVIEW_FILE));
	return {
		probe: (handle: ProbeId): ProbeDir =>
			new ProbeImpl(
				[handle, dir],
				pathToFileURL(join(dir, handle, "ledger.json")),
				persistence,
			),
		target: (): Effect.Effect<TargetUrl, WorkdirFailed> =>
			Effect.tryPromise({
				try: async (): Promise<TargetUrl> => {
					const record = await persistence.readReview(reviewFile);
					return TargetUrl.of(record.targetUrl);
				},
				catch: (): WorkdirFailed => WorkdirFailed,
			}),
		saveTarget: (target: TargetUrl): Effect.Effect<TargetUrl, WorkdirFailed> =>
			Effect.tryPromise({
				try: async (): Promise<TargetUrl> => {
					const saved = await persistence.writeReview(reviewFile, {
						targetUrl: target.address(),
					});
					return TargetUrl.of(saved.targetUrl);
				},
				catch: (): WorkdirFailed => WorkdirFailed,
			}),
	};
};

const diskWorkdir = (
	path: string,
	persistence: Persistence = diskPersistence,
): Workdir => ({
	ensure: (): Effect.Effect<ValidatedWorkdir, WorkdirFailed> =>
		Effect.tryPromise({
			try: async (): Promise<ValidatedWorkdir> => {
				await mkdir(path, { recursive: true });
				return validatedAt(path, persistence);
			},
			catch: (): WorkdirFailed => WorkdirFailed,
		}),
});

export { diskWorkdir };
