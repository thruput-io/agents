import { access, constants, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import { NotValid, WorkdirFailed } from "../domain/errors.ts";
import type { Persistence } from "../domain/persistance.ts";
import { type ProbeDir, ProbeImpl } from "../domain/probe-dir.ts";
import { TargetUrl } from "../domain/target-url.ts";
import type { ValidatedWorkdir } from "../domain/validated-workdir.ts";
import type { Workdir } from "../domain/workdir.ts";
import type { PostingState, ProbeId } from "../generated/domain/domain.g.ts";
import { diskPersistence } from "./persistance.ts";

const REVIEW_FILE = "review.json";

const toNotValid = (err: Error): NotValid => NotValid.fromCause(err);
const toWorkdirFailed = (err: Error): WorkdirFailed =>
	WorkdirFailed.fromCause(err);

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
		review: (): Effect.Effect<readonly [TargetUrl, PostingState], NotValid> =>
			Effect.tryPromise(
				async (): Promise<readonly [TargetUrl, PostingState]> => {
					const record = await persistence.readReview(reviewFile);
					return [TargetUrl.of(record.targetUrl), record.posting];
				},
			).pipe(Effect.mapError(toNotValid)),
		saveTarget: (target: TargetUrl): Effect.Effect<TargetUrl, WorkdirFailed> =>
			Effect.tryPromise(async (): Promise<TargetUrl> => {
				const saved = await persistence.writeReview(reviewFile, {
					targetUrl: target.address(),
					posting: "pending",
				});
				return TargetUrl.of(saved.targetUrl);
			}).pipe(Effect.mapError(toWorkdirFailed)),
		recordPosting: (
			posting: PostingState,
		): Effect.Effect<PostingState, NotValid> =>
			Effect.tryPromise(async (): Promise<PostingState> => {
				const existing = await persistence.readReview(reviewFile);
				const saved = await persistence.writeReview(reviewFile, {
					targetUrl: existing.targetUrl,
					posting,
				});
				return saved.posting;
			}).pipe(Effect.mapError(toNotValid)),
	};
};

const diskWorkdir = (
	path: string,
	persistence: Persistence = diskPersistence,
): Workdir => ({
	ensure: (): Effect.Effect<ValidatedWorkdir, WorkdirFailed> =>
		Effect.tryPromise(async (): Promise<ValidatedWorkdir> => {
			await mkdir(path, { recursive: true });
			await access(path, constants.W_OK);
			return validatedAt(path, persistence);
		}).pipe(Effect.mapError(toWorkdirFailed)),
	open: (): Effect.Effect<ValidatedWorkdir, NotValid> =>
		Effect.tryPromise(async (): Promise<ValidatedWorkdir> => {
			await persistence.readReview(pathToFileURL(join(path, REVIEW_FILE)));
			return validatedAt(path, persistence);
		}).pipe(Effect.mapError(toNotValid)),
});

export { diskWorkdir };
