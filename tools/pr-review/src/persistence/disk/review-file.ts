import {
	appendFile,
	mkdir,
	readdir,
	readFile,
	writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { WorkdirPath } from "../../generated/domain/workdir-path.g.ts";
import { JsonText } from "../../generated/persistence/json-text.g.ts";
import type { StoredPlace } from "../../generated/persistence/stored-place.g.ts";
import { StoredRecording } from "../../generated/persistence/stored-recording.g.ts";
import { StoredReview } from "../../generated/persistence/stored-review.g.ts";
import { StoredStart } from "../../generated/persistence/stored-start.g.ts";

interface ReviewFile {
	readonly read: () => Promise<StoredReview>;
	readonly write: (start: StoredStart) => Promise<void>;
	readonly append: (recording: StoredRecording) => Promise<void>;
}

type ReviewFiles = (place: StoredPlace) => ReviewFile;

const LEDGER = "ledger";
const START = "start.json";
const EXT = ".jsonl";

const jsonOf = <Shape extends z.ZodType>(
	shape: Shape,
): z.ZodCodec<typeof JsonText, Shape> =>
	z.codec(JsonText, shape, {
		decode: (text: JsonText): z.input<Shape> => JSON.parse(text),
		encode: (value: z.input<Shape>): JsonText => JSON.stringify(value),
	});

const StartLine = jsonOf(StoredStart);
const RecordingLine = jsonOf(StoredRecording);

const recordingsIn = (text: JsonText): readonly StoredRecording[] =>
	text
		.trimEnd()
		.split("\n")
		.map((line: JsonText): StoredRecording => RecordingLine.decode(line));

const readProbes = async (
	ledger: WorkdirPath,
): Promise<readonly StoredRecording[]> => {
	const files = (await readdir(ledger))
		.filter((name) => name.endsWith(EXT))
		.sort();
	const texts = await Promise.all(
		files.map((name) => readFile(join(ledger, name), "utf8")),
	);
	return texts.flatMap(recordingsIn);
};

const reviewFileAt: ReviewFiles = (place: StoredPlace): ReviewFile => {
	const ledger = join(place.directory, LEDGER);
	const startFile = join(ledger, START);

	return {
		read: async (): Promise<StoredReview> =>
			StoredReview.parse({
				start: StartLine.decode((await readFile(startFile, "utf8")).trimEnd()),
				recordings: await readProbes(ledger),
			}),
		write: async (start: StoredStart): Promise<void> => {
			await mkdir(ledger, { recursive: true });
			await writeFile(startFile, `${StartLine.encode(start)}\n`);
		},
		append: (recording: StoredRecording): Promise<void> =>
			appendFile(
				join(ledger, `${recording.probe}${EXT}`),
				`${RecordingLine.encode(recording)}\n`,
			),
	};
};

export type { ReviewFile, ReviewFiles };
export { reviewFileAt };
