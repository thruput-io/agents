import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { StoredPlace } from "../../generated/perimeters/stored-place.g.ts";
import { StoredRecording } from "../../generated/perimeters/stored-recording.g.ts";
import type { StoredReview } from "../../generated/perimeters/stored-review.g.ts";
import { StoredStart } from "../../generated/perimeters/stored-start.g.ts";

interface ReviewFile {
	readonly create: () => Promise<StoredPlace>;
	readonly read: () => Promise<StoredReview>;
	readonly write: (start: StoredStart) => Promise<void>;
	readonly append: (recording: StoredRecording) => Promise<void>;
}

type ReviewFiles = (place: StoredPlace) => ReviewFile;

const FILE = "review.jsonl";

const jsonOf = <Shape extends z.ZodType>(
	shape: Shape,
): z.ZodCodec<z.ZodString, Shape> =>
	z.codec(z.string(), shape, {
		decode: (text: string): z.input<Shape> => JSON.parse(text),
		encode: (value: z.input<Shape>): string => JSON.stringify(value),
	});

const StartLine = jsonOf(StoredStart);
const RecordingLine = jsonOf(StoredRecording);

const reviewReadFrom = (text: string): StoredReview => {
	const [first = "", ...rest] = text.trimEnd().split("\n");

	return {
		start: StartLine.decode(first),
		recordings: rest.map(
			(line: string): StoredRecording => RecordingLine.decode(line),
		),
	};
};

const reviewFileAt: ReviewFiles = (place: StoredPlace): ReviewFile => {
	const file = join(place.directory, FILE);

	return {
		create: async (): Promise<StoredPlace> => {
			await mkdir(place.directory, { recursive: true });

			return place;
		},
		read: async (): Promise<StoredReview> =>
			reviewReadFrom(await readFile(file, "utf8")),
		write: (start: StoredStart): Promise<void> =>
			writeFile(file, `${StartLine.encode(start)}\n`),
		append: (recording: StoredRecording): Promise<void> =>
			appendFile(file, `${RecordingLine.encode(recording)}\n`),
	};
};

export type { ReviewFile, ReviewFiles };
export { reviewFileAt };
