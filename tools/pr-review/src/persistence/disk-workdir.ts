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
import type { PostingState, ProbeId } from "../generated/domain/domain.g.ts";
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
		review: (): Effect.Effect<
			readonly [TargetUrl, PostingState],
			WorkdirFailed
		> =>
			Effect.tryPromise({
				try: async (): Promise<readonly [TargetUrl, PostingState]> => {
					const record = await persistence.readReview(reviewFile);
					return [TargetUrl.of(record.targetUrl), record.posting];
				},
				catch: (): WorkdirFailed => WorkdirFailed,
			}),
		saveReview: (
			target: TargetUrl,
			posting: PostingState,
		): Effect.Effect<PostingState, WorkdirFailed> =>
			Effect.tryPromise({
				try: async (): Promise<PostingState> => {
					const saved = await persistence.writeReview(reviewFile, {
						targetUrl: target.address(),
						posting,
					});
					return saved.posting;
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
