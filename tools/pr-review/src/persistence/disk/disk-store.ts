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
import type { Rulebook } from "../../generated/perimeters/rulebook.g.ts";
import type { StoredPlace } from "../../generated/perimeters/stored-place.g.ts";
import {
	nothingStored,
	notWritable,
	placeHeldBy,
	reviewFrom,
	storedRecording,
} from "../../perimeters/disk.ts";
import { createdAt, placeOf, placeUnder } from "../../perimeters/session.ts";
import { storedStart } from "../../perimeters/stored-review.ts";
import type { ReviewFile, ReviewFiles } from "./review-file.ts";

interface Keeping {
	readonly files: ReviewFiles;
	readonly rulebook: Rulebook;
}

const reviewAt = (
	{ files, rulebook }: Keeping,
	place: StoredPlace,
): Effect.Effect<Review, NoReview> =>
	Effect.tryPromise({
		try: (): ReturnType<ReviewFile["read"]> => files(place).read(),
		catch: nothingStored,
	}).pipe(Effect.map(reviewFrom(rulebook, place)));

const assignmentOf = (
	keeping: Keeping,
	probe: Probe,
): Effect.Effect<Assignment, NoReview> =>
	reviewAt(keeping, placeHeldBy(probe)).pipe(
		Effect.flatMap(
			(review: Review): Effect.Effect<Assignment, NoReview> =>
				review.assignmentOf(probe),
		),
	);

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
	keeping: Keeping,
	probe: Probe,
	recorded: Recorded,
): Effect.Effect<Review, NotRecorded> =>
	Effect.tryPromise({
		try: (): Promise<void> =>
			keeping
				.files(placeHeldBy(probe))
				.append(storedRecording(probe, recorded)),
		catch: notWritable,
	}).pipe(
		Effect.flatMap(
			(): Effect.Effect<Review, NoReview> =>
				reviewAt(keeping, placeHeldBy(probe)),
		),
	);

const diskStoreOver = (files: ReviewFiles, rulebook: Rulebook): ReviewStore => {
	const keeping: Keeping = { files, rulebook };

	return {
		created: (workdir: Workdir): Effect.Effect<CreatedDir, WorkdirFailed> =>
			made(files(placeUnder(workdir))),
		save: (session: Session, review: Review) =>
			saved(files(placeOf(session)), review),
		inWorkdir: (session: Session): Effect.Effect<Review, NoReview> =>
			reviewAt(keeping, placeOf(session)),
		ofProbe: (probe: Probe): Effect.Effect<Assignment, NoReview> =>
			assignmentOf(keeping, probe),
		append: (probe: Probe, recorded: Recorded) =>
			assignmentOf(keeping, probe).pipe(
				Effect.flatMap(
					(): Effect.Effect<Review, NotRecorded> =>
						added(keeping, probe, recorded),
				),
			),
	};
};

export { diskStoreOver };
