import { Effect } from "effect";
import type { CreatedDir } from "../../domain/created-dir.ts";
import type { History } from "../../domain/history.ts";
import type { HistoryStore } from "../../domain/history-store.ts";
import { NoReview } from "../../domain/no-review.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Recorded, Review } from "../../domain/review.ts";
import type { NotRecorded } from "../../domain/review-store.ts";
import type { Session } from "../../domain/session.ts";
import type { Workdir } from "../../domain/workdir.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import { createdAt, placeOf, placeUnder } from "../../perimeters/session.ts";
import {
	historyFrom,
	placeHeldBy,
	storedRecording,
	storedStart,
} from "../../perimeters/stored-review.ts";
import type { ReviewFile, ReviewFiles } from "./review-file.ts";

const nothingStored = (): NoReview => NoReview.create();

const notWritable = (): WorkdirFailed => WorkdirFailed.create();

const historyIn = (file: ReviewFile): Effect.Effect<History, NoReview> =>
	Effect.tryPromise({
		try: (): ReturnType<ReviewFile["read"]> => file.read(),
		catch: nothingStored,
	}).pipe(Effect.map(historyFrom));

const made = (file: ReviewFile): Effect.Effect<CreatedDir, WorkdirFailed> =>
	Effect.tryPromise({
		try: (): ReturnType<ReviewFile["create"]> => file.create(),
		catch: notWritable,
	}).pipe(Effect.map(createdAt));

const saved = (
	file: ReviewFile,
	review: Review,
): Effect.Effect<Review, WorkdirFailed> =>
	Effect.tryPromise({
		try: (): Promise<void> => file.write(storedStart(review)),
		catch: notWritable,
	}).pipe(Effect.map((): Review => review));

const added = (
	file: ReviewFile,
	probe: Probe,
	recorded: Recorded,
): Effect.Effect<History, NotRecorded> =>
	Effect.tryPromise({
		try: (): Promise<void> => file.append(storedRecording(probe, recorded)),
		catch: notWritable,
	}).pipe(
		Effect.flatMap((): Effect.Effect<History, NoReview> => historyIn(file)),
	);

const diskStoreOver = (files: ReviewFiles): HistoryStore => ({
	created: (workdir: Workdir): Effect.Effect<CreatedDir, WorkdirFailed> =>
		made(files(placeUnder(workdir))),
	save: (
		session: Session,
		review: Review,
	): Effect.Effect<Review, WorkdirFailed> =>
		saved(files(placeOf(session)), review),
	inWorkdir: (session: Session): Effect.Effect<History, NoReview> =>
		historyIn(files(placeOf(session))),
	ofProbe: (probe: Probe): Effect.Effect<History, NoReview> =>
		historyIn(files(placeHeldBy(probe))),
	append: (
		probe: Probe,
		recorded: Recorded,
	): Effect.Effect<History, NotRecorded> =>
		added(files(placeHeldBy(probe)), probe, recorded),
});

export { diskStoreOver };
