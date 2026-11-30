import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { Effect } from "effect";
import type { Assignment } from "../../domain/assignment.ts";
import type { CreatedDir } from "../../domain/created-dir.ts";
import type { NoReview } from "../../domain/no-review.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Recorded, Review } from "../../domain/review.ts";
import type { NotRecorded, ReviewStore } from "../../domain/review-store.ts";
import type { Session } from "../../domain/session.ts";
import type { Workdir } from "../../domain/workdir.ts";
import type { WorkdirFailed } from "../../domain/workdir-failed.ts";
import type { StoredPlace } from "../../generated/perimeters/stored-place.g.ts";
import {
	fileIn,
	fileOf,
	nothingStored,
	notWritable,
	reviewOfText,
	writtenRecording,
	writtenReview,
} from "../../perimeters/disk.ts";
import { createdAt, placeUnder } from "../../perimeters/session.ts";

const reviewIn = (session: Session): Effect.Effect<Review, NoReview> =>
	Effect.tryPromise({
		try: (): Promise<string> => readFile(fileIn(session), "utf8"),
		catch: nothingStored,
	}).pipe(Effect.map(reviewOfText));

const reviewHeldBy = (probe: Probe): Effect.Effect<Review, NoReview> =>
	Effect.tryPromise({
		try: (): Promise<string> => readFile(fileOf(probe), "utf8"),
		catch: nothingStored,
	}).pipe(Effect.map(reviewOfText));

const assignmentOf = (probe: Probe): Effect.Effect<Assignment, NoReview> =>
	reviewHeldBy(probe).pipe(
		Effect.flatMap(
			(review: Review): Effect.Effect<Assignment, NoReview> =>
				review.assignmentOf(probe),
		),
	);

const made = (place: StoredPlace): Effect.Effect<CreatedDir, WorkdirFailed> =>
	Effect.tryPromise({
		try: (): Promise<string | undefined> =>
			mkdir(place.directory, { recursive: true }),
		catch: notWritable,
	}).pipe(Effect.map((): CreatedDir => createdAt(place)));

const added = (
	probe: Probe,
	recorded: Recorded,
): Effect.Effect<void, WorkdirFailed> =>
	Effect.tryPromise({
		try: (): Promise<void> =>
			appendFile(fileOf(probe), writtenRecording(probe, recorded)),
		catch: notWritable,
	});

const diskStore: ReviewStore = {
	created: (workdir: Workdir): Effect.Effect<CreatedDir, WorkdirFailed> =>
		made(placeUnder(workdir)),
	save: (
		session: Session,
		review: Review,
	): Effect.Effect<Review, WorkdirFailed> =>
		Effect.tryPromise({
			try: (): Promise<void> =>
				writeFile(fileIn(session), writtenReview(review)),
			catch: notWritable,
		}).pipe(Effect.map((): Review => review)),
	inWorkdir: reviewIn,
	ofProbe: assignmentOf,
	append: (
		probe: Probe,
		recorded: Recorded,
	): Effect.Effect<Review, NotRecorded> =>
		assignmentOf(probe).pipe(
			Effect.flatMap(
				(): Effect.Effect<void, WorkdirFailed> => added(probe, recorded),
			),
			Effect.flatMap(
				(): Effect.Effect<Review, NoReview> => reviewHeldBy(probe),
			),
		),
};

export { diskStore };
