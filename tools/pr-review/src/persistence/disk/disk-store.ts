import { Effect } from "effect";
import {
	encodePlaceSession,
	encodeProbeSession,
} from "../../codecs/persistence/session-place.ts";
import {
	decodeStoredReview,
	encodeStoredRecording,
	encodeStoredStart,
	noReview,
	workdirFailed,
} from "../../codecs/persistence/stored-review.ts";
import type {
	History,
	HistoryStore,
	NoReview,
	Probe,
	Recorded,
	Review,
	Session,
	WorkdirFailed,
} from "../../domain/index.ts";
import type { ReviewFile, ReviewFiles } from "./review-file.ts";

const historyIn = (file: ReviewFile): Effect.Effect<History, NoReview> =>
	Effect.all([file.read(), file.readPages()]).pipe(
		Effect.flatMap(([stored, pages]) => decodeStoredReview(stored, pages)),
	);

const saved = (
	file: ReviewFile,
	review: Review,
): Effect.Effect<Review, WorkdirFailed> =>
	encodeStoredStart(review).pipe(
		Effect.flatMap(file.write),
		Effect.map((): Review => review),
	);

const added = (
	file: ReviewFile,
	probe: Probe,
	recorded: Recorded,
): Effect.Effect<History, NoReview> =>
	encodeStoredRecording(probe, recorded).pipe(
		Effect.flatMap(file.append),
		Effect.flatMap(() => historyIn(file)),
	);

const diskStoreOver = (files: ReviewFiles): HistoryStore => ({
	save: (
		session: Session,
		review: Review,
	): Effect.Effect<Review, WorkdirFailed> =>
		encodePlaceSession(session).pipe(
			Effect.mapError(workdirFailed),
			Effect.flatMap((place) => saved(files(place), review)),
		),
	inWorkdir: (session: Session): Effect.Effect<History, NoReview> =>
		encodePlaceSession(session).pipe(
			Effect.mapError(noReview),
			Effect.flatMap((place) => historyIn(files(place))),
		),
	ofProbe: (probe: Probe): Effect.Effect<History, NoReview> =>
		encodeProbeSession(probe).pipe(
			Effect.mapError(noReview),
			Effect.flatMap(({ directory }) => historyIn(files(directory))),
		),
	append: (
		probe: Probe,
		recorded: Recorded,
	): Effect.Effect<History, NoReview> =>
		encodeProbeSession(probe).pipe(
			Effect.mapError(noReview),
			Effect.flatMap(({ directory }) =>
				added(files(directory), probe, recorded),
			),
		),
});

export { diskStoreOver };
