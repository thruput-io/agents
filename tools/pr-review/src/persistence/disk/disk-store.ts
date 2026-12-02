import { Effect } from "effect";
import { noReview } from "../../codecs/failure-answer.ts";
import { ProbeSessionCodec } from "../../codecs/probe-session.ts";
import { PlaceSessionCodec } from "../../codecs/session.ts";
import {
	StoredRecordingCodec,
	StoredReviewCodec,
	StoredStartCodec,
} from "../../codecs/stored-review.ts";
import type { History } from "../../domain/history.ts";
import type { HistoryStore } from "../../domain/history-store.ts";
import type { NoReview } from "../../domain/no-review.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Recorded, Review } from "../../domain/review.ts";
import type { Session } from "../../domain/session.ts";
import type { ReviewFile, ReviewFiles } from "./review-file.ts";

const nothingStored = (): NoReview => noReview();

const historyIn = (file: ReviewFile): Effect.Effect<History, NoReview> =>
	Effect.tryPromise({
		try: file.read,
		catch: nothingStored,
	}).pipe(Effect.map((stored): History => StoredReviewCodec.decode(stored)));

const saved = (file: ReviewFile, review: Review): Effect.Effect<Review> =>
	Effect.promise(
		(): Promise<void> => file.write(StoredStartCodec.encode(review)),
	).pipe(Effect.map((): Review => review));

const added = (
	file: ReviewFile,
	probe: Probe,
	recorded: Recorded,
): Effect.Effect<History, NoReview> =>
	Effect.promise(
		(): Promise<void> =>
			file.append(StoredRecordingCodec.encode([probe, recorded])),
	).pipe(
		Effect.flatMap((): Effect.Effect<History, NoReview> => historyIn(file)),
	);

const diskStoreOver = (files: ReviewFiles): HistoryStore => ({
	save: (session: Session, review: Review): Effect.Effect<Review> =>
		saved(files(PlaceSessionCodec.encode(session)), review),
	inWorkdir: (session: Session): Effect.Effect<History, NoReview> =>
		historyIn(files(PlaceSessionCodec.encode(session))),
	ofProbe: (probe: Probe): Effect.Effect<History, NoReview> =>
		historyIn(files(ProbeSessionCodec.encode(probe).place)),
	append: (
		probe: Probe,
		recorded: Recorded,
	): Effect.Effect<History, NoReview> =>
		added(files(ProbeSessionCodec.encode(probe).place), probe, recorded),
});

export { diskStoreOver };
