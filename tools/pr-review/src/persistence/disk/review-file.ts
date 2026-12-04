import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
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
	PostingState,
	StoredProbeProgress,
	StoredReview,
	StoredStart,
} from "../../generated/persistence/stored-review.g.ts";

interface ReviewFile {
	readonly read: () => Effect.Effect<StoredReview, NoReview>;
	readonly writeStart: (
		start: StoredStart,
		posting: PostingState,
	) => Effect.Effect<void, WorkdirFailed>;
	readonly writeProbe: (
		progress: StoredProbeProgress,
	) => Effect.Effect<void, NoReview>;
	readonly writePosting: (
		posting: PostingState,
	) => Effect.Effect<void, NoReview>;
}

type ReviewFiles = (directory: WorkdirPath) => ReviewFile;

const LEDGER = "ledger";
const START = "start.json";
const POSTING = "posting.json";
const PROBE_PREFIX = "probe-";
const EXT = ".json";

const ajv = new Ajv2020({ strict: false });
addFormats.default(ajv);

const checkReview = ajv.compile<StoredReview>(storedReviewSchema);

const readJson = async (filePath: WorkdirPath): Promise<object> =>
	JSON.parse(await readFile(filePath, "utf8"));

const writeJson = async (
	filePath: WorkdirPath,
	value: object | PostingState,
): Promise<void> => {
	await mkdir(dirname(filePath), { recursive: true });
	await writeFile(filePath, JSON.stringify(value), "utf8");
};

const readProbes = async (ledger: WorkdirPath): Promise<object[]> => {
	const files = (await readdir(ledger))
		.filter((name) => name.startsWith(PROBE_PREFIX) && name.endsWith(EXT))
		.sort();

	return Promise.all(files.map((name) => readJson(join(ledger, name))));
};

const readCandidate = async (
	ledger: WorkdirPath,
	startFile: WorkdirPath,
	postingFile: WorkdirPath,
): Promise<object> => ({
	start: await readJson(startFile),
	posting: await readJson(postingFile),
	probes: await readProbes(ledger),
});

const writeStartIn =
	(startFile: WorkdirPath, postingFile: WorkdirPath) =>
	(
		start: StoredStart,
		posting: PostingState,
	): Effect.Effect<void, WorkdirFailed> =>
		Effect.tryPromise({
			try: async (): Promise<void> => {
				await writeJson(startFile, start);
				await writeJson(postingFile, posting);
			},
			catch: workdirFailed,
		});

const writeProbeIn =
	(ledger: WorkdirPath) =>
	(progress: StoredProbeProgress): Effect.Effect<void, NoReview> =>
		Effect.tryPromise({
			try: (): Promise<void> =>
				writeJson(
					join(ledger, `${PROBE_PREFIX}${progress.probe}${EXT}`),
					progress,
				),
			catch: noReview,
		});

const writePostingIn =
	(postingFile: WorkdirPath) =>
	(posting: PostingState): Effect.Effect<void, NoReview> =>
		Effect.tryPromise({
			try: (): Promise<void> => writeJson(postingFile, posting),
			catch: noReview,
		});

const reviewFileAt: ReviewFiles = (directory: WorkdirPath): ReviewFile => {
	const ledger = join(directory, LEDGER);
	const startFile = join(ledger, START);
	const postingFile = join(ledger, POSTING);

	return {
		read: (): Effect.Effect<StoredReview, NoReview> =>
			Effect.tryPromise({
				try: (): Promise<object> =>
					readCandidate(ledger, startFile, postingFile),
				catch: noReview,
			}).pipe(Effect.filterOrFail(checkReview, noReview)),
		writeStart: writeStartIn(startFile, postingFile),
		writeProbe: writeProbeIn(ledger),
		writePosting: writePostingIn(postingFile),
	};
};

export type { ReviewFile, ReviewFiles };
export { reviewFileAt };
