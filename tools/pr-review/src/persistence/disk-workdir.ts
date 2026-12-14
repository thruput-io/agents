import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import { WorkdirFailed } from "../domain/errors.ts";
import type { Persistence } from "../domain/persistance.ts";
import { type ProbeDir, ProbeImpl } from "../domain/probe-dir.ts";
import type { ValidatedWorkdir } from "../domain/validated-workdir.ts";
import type { Workdir } from "../domain/workdir.ts";
import type { ProbeId, ReviewRecord } from "../generated/domain/domain.g.ts";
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
		review: (): Effect.Effect<ReviewRecord, WorkdirFailed> =>
			Effect.tryPromise({
				try: (): Promise<ReviewRecord> => persistence.readReview(reviewFile),
				catch: (): WorkdirFailed => WorkdirFailed,
			}),
		saveReview: (
			record: ReviewRecord,
		): Effect.Effect<ReviewRecord, WorkdirFailed> =>
			Effect.tryPromise({
				try: (): Promise<ReviewRecord> =>
					persistence.writeReview(reviewFile, record),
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
