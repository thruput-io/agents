import {
	appendFile,
	mkdir,
	readdir,
	readFile,
	writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { Effect } from "effect";
import storedReviewSchema from "../../../schemas/stored-review.schema.json" with {
	type: "json",
};
import {
	noReview,
	workdirFailed,
} from "../../codecs/persistence/stored-review.ts";
import type { NoReview, WorkdirFailed } from "../../domain/index.ts";
import type { WorkdirPath } from "../../generated/persistence/stored-place.g.ts";
import type {
	StoredRecording,
	StoredReview,
	StoredStart,
} from "../../generated/persistence/stored-review.g.ts";

interface ReviewFile {
	readonly read: () => Effect.Effect<StoredReview, NoReview>;
	readonly write: (start: StoredStart) => Effect.Effect<void, WorkdirFailed>;
	readonly append: (
		recording: StoredRecording,
	) => Effect.Effect<void, NoReview>;
}

type ReviewFiles = (directory: WorkdirPath) => ReviewFile;

const LEDGER = "ledger";
const START = "start.json";
const EXT = ".jsonl";

const ajv = new Ajv2020();
addFormats.default(ajv);

const checkReview = ajv.compile<StoredReview>(storedReviewSchema);

const parseLine = (text: string): object => JSON.parse(text);

const toLine = (value: object): string => `${JSON.stringify(value)}\n`;

const recordingsIn = (text: string): object[] =>
	text
		.trimEnd()
		.split("\n")
		.filter((line: string) => line.length > 0)
		.map(parseLine);

const readRecordings = async (ledger: WorkdirPath): Promise<object[]> => {
	const files = (await readdir(ledger))
		.filter((name) => name.endsWith(EXT))
		.sort();
	const texts = await Promise.all(
		files.map((name) => readFile(join(ledger, name), "utf8")),
	);

	return texts.flatMap(recordingsIn);
};

const readCandidate = async (
	ledger: WorkdirPath,
	startFile: WorkdirPath,
): Promise<object> => ({
	start: parseLine((await readFile(startFile, "utf8")).trimEnd()),
	recordings: await readRecordings(ledger),
});

const writeStartIn =
	(ledger: WorkdirPath, startFile: WorkdirPath) =>
	(start: StoredStart): Effect.Effect<void, WorkdirFailed> =>
		Effect.tryPromise({
			try: async (): Promise<void> => {
				await mkdir(ledger, { recursive: true });
				await writeFile(startFile, toLine(start), "utf8");
			},
			catch: workdirFailed,
		});

const appendRecordingIn =
	(ledger: WorkdirPath) =>
	(recording: StoredRecording): Effect.Effect<void, NoReview> =>
		Effect.tryPromise({
			try: (): Promise<void> =>
				appendFile(
					join(ledger, `${recording.probe}${EXT}`),
					toLine(recording),
					"utf8",
				),
			catch: noReview,
		});

const reviewFileAt: ReviewFiles = (directory: WorkdirPath): ReviewFile => {
	const ledger = join(directory, LEDGER);
	const startFile = join(ledger, START);

	return {
		read: (): Effect.Effect<StoredReview, NoReview> =>
			Effect.tryPromise({
				try: (): Promise<object> => readCandidate(ledger, startFile),
				catch: noReview,
			}).pipe(Effect.filterOrFail(checkReview, noReview)),
		write: writeStartIn(ledger, startFile),
		append: appendRecordingIn(ledger),
	};
};

export type { ReviewFile, ReviewFiles };
export { reviewFileAt };
