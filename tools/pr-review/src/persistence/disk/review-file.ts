import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { StoredPlace } from "../../generated/perimeters/stored-place.g.ts";
import type { StoredRecording } from "../../generated/perimeters/stored-recording.g.ts";
import type { StoredReview } from "../../generated/perimeters/stored-review.g.ts";
import type { StoredStart } from "../../generated/perimeters/stored-start.g.ts";
import { RecordingLine, ReviewText, StartLine } from "../../perimeters/disk.ts";

interface ReviewFile {
	readonly create: () => Promise<StoredPlace>;
	readonly read: () => Promise<StoredReview>;
	readonly write: (start: StoredStart) => Promise<void>;
	readonly append: (recording: StoredRecording) => Promise<void>;
}

type ReviewFiles = (place: StoredPlace) => ReviewFile;

const FILE = "review.jsonl";

const reviewFileAt: ReviewFiles = (place: StoredPlace): ReviewFile => {
	const file = join(place.directory, FILE);

	return {
		create: async (): Promise<StoredPlace> => {
			await mkdir(place.directory, { recursive: true });

			return place;
		},
		read: async (): Promise<StoredReview> =>
			ReviewText.decode(await readFile(file, "utf8")),
		write: (start: StoredStart): Promise<void> =>
			writeFile(file, `${StartLine.encode(start)}\n`),
		append: (recording: StoredRecording): Promise<void> =>
			appendFile(file, `${RecordingLine.encode(recording)}\n`),
	};
};

export type { ReviewFile, ReviewFiles };
export { reviewFileAt };
