import type { StoredPlace } from "../../generated/persistence/stored-place.g.ts";
import type { StoredRecording } from "../../generated/persistence/stored-recording.g.ts";
import { StoredReview } from "../../generated/persistence/stored-review.g.ts";
import type { StoredStart } from "../../generated/persistence/stored-start.g.ts";
import type { ReviewFile, ReviewFiles } from "./review-file.ts";

type Kept = Map<StoredPlace["directory"], StoredReview>;

const keptOf = (kept: Kept, place: StoredPlace): StoredReview =>
	StoredReview.parse(kept.get(place.directory));

const filesOver =
	(kept: Kept): ReviewFiles =>
	(place: StoredPlace): ReviewFile => ({
		read: (): Promise<StoredReview> =>
			Promise.resolve().then((): StoredReview => keptOf(kept, place)),
		write: (start: StoredStart): Promise<void> =>
			Promise.resolve().then((): void => {
				kept.set(place.directory, { start, recordings: [] });
			}),
		append: (recording: StoredRecording): Promise<void> =>
			Promise.resolve().then((): void => {
				const { start, recordings } = keptOf(kept, place);

				kept.set(place.directory, {
					start,
					recordings: [...recordings, recording],
				});
			}),
	});

export type { Kept };
export { filesOver };
