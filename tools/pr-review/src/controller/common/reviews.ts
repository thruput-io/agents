import { Effect } from "effect";
import type { Assignment } from "../../domain/assignment.ts";
import type { History } from "../../domain/history.ts";
import type { HistoryStore } from "../../domain/history-store.ts";
import type { NoReview } from "../../domain/no-review.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Recorded, Review } from "../../domain/review.ts";
import type { NotRecorded, ReviewStore } from "../../domain/review-store.ts";
import type { Session } from "../../domain/session.ts";
import type { Probes } from "../../domain/task.ts";
import type { TaskSource } from "../../domain/task-source.ts";

const reviewed =
	(probes: Effect.Effect<Probes>) =>
	(history: History): Effect.Effect<Review> =>
		Effect.map(probes, (found: Probes): Review => history.reviewOf(found));

const assigned = (
	histories: HistoryStore,
	tasks: TaskSource,
	probe: Probe,
): Effect.Effect<Assignment, NoReview> =>
	histories.ofProbe(probe).pipe(
		Effect.flatMap(reviewed(tasks.probesBeside(probe))),
		Effect.flatMap(
			(review: Review): Effect.Effect<Assignment, NoReview> =>
				review.assignmentOf(probe),
		),
	);

const reviewStoreOver = (
	histories: HistoryStore,
	tasks: TaskSource,
): ReviewStore => ({
	created: histories.created,
	save: histories.save,
	inWorkdir: (session: Session): Effect.Effect<Review, NoReview> =>
		histories
			.inWorkdir(session)
			.pipe(Effect.flatMap(reviewed(tasks.probesIn(session)))),
	ofProbe: (probe: Probe): Effect.Effect<Assignment, NoReview> =>
		assigned(histories, tasks, probe),
	append: (
		probe: Probe,
		recorded: Recorded,
	): Effect.Effect<Review, NotRecorded> =>
		assigned(histories, tasks, probe).pipe(
			Effect.flatMap(
				(): Effect.Effect<History, NotRecorded> =>
					histories.append(probe, recorded),
			),
			Effect.flatMap(reviewed(tasks.probesBeside(probe))),
		),
});

export { reviewStoreOver };
