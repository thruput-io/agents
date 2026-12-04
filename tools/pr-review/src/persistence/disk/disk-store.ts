import { Effect } from "effect";
import {
	encodePlaceSession,
	encodeProbeSession,
} from "../../codecs/persistence/session-place.ts";
import {
	decodeStoredReview,
	encodePostingState,
	encodeStoredProbe,
	encodeStoredStart,
	isPost,
	noReview,
	workdirFailed,
} from "../../codecs/persistence/stored-review.ts";
import type {
	History,
	HistoryStore,
	NoReview,
	Probe,
	ProbeProgress,
	Recorded,
	Review,
	Session,
	WorkdirFailed,
} from "../../domain/index.ts";
import type { ReviewFile, ReviewFiles } from "./review-file.ts";

const historyIn = (file: ReviewFile): Effect.Effect<History, NoReview> =>
	file.read().pipe(Effect.flatMap(decodeStoredReview));

const saved = (
	file: ReviewFile,
	review: Review,
): Effect.Effect<Review, WorkdirFailed> =>
	encodeStoredStart(review).pipe(
		Effect.flatMap((start) => file.writeStart(start, encodePostingState([]))),
		Effect.map((): Review => review),
	);

const writeProbeProgress =
	(file: ReviewFile, probe: Probe) =>
	(progress: ProbeProgress): Effect.Effect<void, NoReview> =>
		encodeStoredProbe(probe, progress).pipe(Effect.flatMap(file.writeProbe));

const persistChange =
	(file: ReviewFile, probe: Probe, recorded: Recorded) =>
	(next: History): Effect.Effect<History, NoReview> => {
		if (isPost(recorded)) {
			return file
				.writePosting(encodePostingState(next.posts()))
				.pipe(Effect.map((): History => next));
		}

		return next.progressOf(probe).pipe(
			Effect.flatMap(writeProbeProgress(file, probe)),
			Effect.map((): History => next),
		);
	};

const added = (
	file: ReviewFile,
	probe: Probe,
	recorded: Recorded,
): Effect.Effect<History, NoReview> =>
	historyIn(file).pipe(
		Effect.map((history: History): History => history.after(probe, recorded)),
		Effect.flatMap(persistChange(file, probe, recorded)),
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
