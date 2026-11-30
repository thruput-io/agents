import type { StoredPlace } from "../../generated/perimeters/stored-place.g.ts";
import type { StoredRecording } from "../../generated/perimeters/stored-recording.g.ts";
import { StoredReview } from "../../generated/perimeters/stored-review.g.ts";
import type { StoredStart } from "../../generated/perimeters/stored-start.g.ts";
import type { ReviewFile, ReviewFiles } from "./review-file.ts";

type Kept = Map<StoredPlace["directory"], StoredReview>;

const keptOf = (kept: Kept, place: StoredPlace): StoredReview =>
	StoredReview.parse(kept.get(place.directory));

const filesOver =
	(kept: Kept): ReviewFiles =>
	(place: StoredPlace): ReviewFile => ({
		create: (): Promise<StoredPlace> => Promise.resolve(place),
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

const readOnly =
	(kept: Kept): ReviewFiles =>
	(place: StoredPlace): ReviewFile => ({
		...filesOver(kept)(place),
		create: (): Promise<StoredPlace> => Promise.reject(new Error("read only")),
		write: (): Promise<void> => Promise.reject(new Error("read only")),
		append: (): Promise<void> => Promise.reject(new Error("read only")),
	});

export type { Kept };
export { filesOver, readOnly };
