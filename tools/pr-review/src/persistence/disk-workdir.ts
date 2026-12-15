import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import { type HostError, WorkdirFailed } from "../domain/errors.ts";
import type { Persistence } from "../domain/persistance.ts";
import { type ProbeDir, ProbeImpl } from "../domain/probe-dir.ts";
import { TargetUrl } from "../domain/target-url.ts";
import type { ValidatedWorkdir } from "../domain/validated-workdir.ts";
import type { Workdir } from "../domain/workdir.ts";
import {
	PostingState,
	type ProbeId,
	type Verdict,
} from "../generated/domain/domain.g.ts";
import { diskPersistence } from "./persistance.ts";

const REVIEW_FILE = "review.json";

const readReviewAt = (
	reviewFile: URL,
	persistence: Persistence,
): Effect.Effect<readonly [TargetUrl, PostingState], WorkdirFailed> =>
	Effect.tryPromise({
		try: async (): Promise<readonly [TargetUrl, PostingState]> => {
			const record = await persistence.readReview(reviewFile);
			return [TargetUrl.of(record.targetUrl), record.posting];
		},
		catch: (): WorkdirFailed => WorkdirFailed,
	});

const saveReviewAt = (
	reviewFile: URL,
	persistence: Persistence,
	[target, posting]: readonly [TargetUrl, PostingState],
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
	});

const recordPostingAt = (
	reviewFile: URL,
	persistence: Persistence,
	post: (target: TargetUrl) => Effect.Effect<readonly Verdict[], HostError>,
): Effect.Effect<PostingState, WorkdirFailed> =>
	readReviewAt(reviewFile, persistence).pipe(
		Effect.flatMap(([target, current]) => {
			if (current === PostingState.enum.posted) {
				return Effect.succeed(current);
			}
			return post(target).pipe(
				Effect.as(PostingState.enum.posted),
				Effect.catch(() => Effect.succeed(PostingState.enum.failed)),
				Effect.flatMap((next) =>
					saveReviewAt(reviewFile, persistence, [target, next]),
				),
			);
		}),
	);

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
		> => readReviewAt(reviewFile, persistence),
		saveReview: (
			target: TargetUrl,
			posting: PostingState,
		): Effect.Effect<PostingState, WorkdirFailed> =>
			saveReviewAt(reviewFile, persistence, [target, posting]),
		recordPosting: (
			post: (target: TargetUrl) => Effect.Effect<readonly Verdict[], HostError>,
		): Effect.Effect<PostingState, WorkdirFailed> =>
			recordPostingAt(reviewFile, persistence, post),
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
