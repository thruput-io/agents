import { Effect } from "effect";
import {
	checkReview,
	noReview,
} from "../../codecs/persistence/stored-review.ts";
import type { NoReview } from "../../domain/no-review.ts";
import type { Page } from "../../domain/page.ts";
import type { WorkdirFailed } from "../../domain/workdir-failed.ts";
import type { WorkdirPath } from "../../generated/persistence/stored-place.g.ts";
import type {
	StoredRecording,
	StoredReview,
	StoredStart,
} from "../../generated/persistence/stored-review.g.ts";
import type { ReviewFile, ReviewFiles } from "./review-file.ts";

type Kept = Map<WorkdirPath, StoredReview>;

const keptOf = (
	kept: Kept,
	directory: WorkdirPath,
): Effect.Effect<StoredReview, NoReview> =>
	Effect.fromNullishOr(kept.get(directory)).pipe(
		Effect.mapError(noReview),
		Effect.filterOrFail(checkReview, noReview),
	);

const filesOver =
	(kept: Kept): ReviewFiles =>
	(directory: WorkdirPath): ReviewFile => ({
		read: (): Effect.Effect<StoredReview, NoReview> => keptOf(kept, directory),
		readPages: (): Effect.Effect<readonly Page[], NoReview> =>
			Effect.succeed([]),
		write: (start: StoredStart): Effect.Effect<void, WorkdirFailed> =>
			Effect.sync((): void => {
				kept.set(directory, { start, recordings: [] });
			}),
		append: (recording: StoredRecording): Effect.Effect<void, NoReview> =>
			keptOf(kept, directory).pipe(
				Effect.flatMap(({ start, recordings }) =>
					Effect.sync((): void => {
						kept.set(directory, {
							start,
							recordings: [...recordings, recording],
						});
					}),
				),
			),
	});

export type { Kept };
export { filesOver };
