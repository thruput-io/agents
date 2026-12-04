import { Effect } from "effect";
import type { Agent } from "./agent.ts";
import { Assignment, type Entry } from "./assignment.ts";
import type { HostError } from "./host-error.ts";
import type { NoPage } from "./no-page.ts";
import { NoReview } from "./no-review.ts";
import type { NotAcknowledged } from "./not-acknowledged.ts";
import { NotDue } from "./not-due.ts";
import type { NotStarted } from "./not-started.ts";
import type { Page } from "./page.ts";
import type { PageView } from "./page-view.ts";
import type { Post } from "./post.ts";
import { Posted } from "./posted.ts";
import { Outcome, type Poster } from "./posting.ts";
import type { Probe } from "./probe.ts";
import type { ProbeSnapshot } from "./probe-progress.ts";
import { ReviewStatus } from "./review-status.ts";
import type { Rule } from "./rule.ts";
import type { TargetUrl } from "./target-url.ts";
import type { Probes, Task } from "./task.ts";

type Recorded = Entry | Post;

type Assigned = readonly [Probe, Assignment];

const isPosted = (post: Post): post is Posted => post instanceof Posted;

const outcomeOf = (assigned: readonly Assigned[]): Outcome =>
	Outcome.of(
		assigned.flatMap(([, assignment]: Assigned) =>
			assignment.ledger().verdicts(),
		),
	);

const restoredAssignedOf = (
	probes: Probes,
	snapshots: readonly ProbeSnapshot[],
): readonly Assigned[] =>
	probes.map((task: Task): Assigned => {
		const [found] = task.probe().selectFrom(snapshots);

		if (found === undefined) {
			return [task.probe(), Assignment.of(task)];
		}

		return [task.probe(), Assignment.restored(task, found)];
	});

class Review {
	private readonly url: TargetUrl;
	private readonly pages: readonly Page[];
	private readonly probes: Probes;
	private readonly assigned: readonly Assigned[];
	private readonly posts: readonly Post[];

	private constructor([url, pages, probes, assigned, posts]: readonly [
		TargetUrl,
		readonly Page[],
		Probes,
		readonly Assigned[],
		readonly Post[],
	]) {
		this.url = url;
		this.pages = pages;
		this.probes = probes;
		this.assigned = assigned;
		this.posts = posts;
		Object.freeze(this);
	}

	static of(url: TargetUrl, pages: readonly Page[], probes: Probes): Review {
		return new Review([url, pages, probes, restoredAssignedOf(probes, []), []]);
	}

	static restored([url, pages, probes, posts, snapshots]: readonly [
		TargetUrl,
		readonly Page[],
		Probes,
		readonly Post[],
		readonly ProbeSnapshot[],
	]): Review {
		return new Review([
			url,
			pages,
			probes,
			restoredAssignedOf(probes, snapshots),
			posts,
		]);
	}

	started<Kept>(
		keep: (url: TargetUrl, pages: readonly Page[], probes: Probes) => Kept,
	): Kept {
		return keep(this.url, this.pages, this.probes);
	}

	assignmentOf(probe: Probe): Effect.Effect<Assignment, NoReview> {
		return Effect.fromNullishOr(probe.selectFrom(this.assigned)[0]).pipe(
			Effect.mapError((): NoReview => NoReview.create()),
		);
	}

	pageOf(
		probe: Probe,
	): Effect.Effect<PageView, NoReview | NotAcknowledged | NoPage> {
		return this.assignmentOf(probe).pipe(
			Effect.flatMap(
				(
					assignment: Assignment,
				): Effect.Effect<PageView, NotAcknowledged | NoPage> =>
					assignment.pageIn(this.pages),
			),
		);
	}

	status(): ReviewStatus {
		return ReviewStatus.of(
			this.assigned.flatMap(([, assignment]: Assigned): readonly Rule[] =>
				assignment.ledger().remaining(),
			),
			this.posts,
		);
	}

	posting(poster: Poster): Effect.Effect<readonly Post[]> {
		return Effect.succeed(this.status()).pipe(
			Effect.filterOrFail(
				(status: ReviewStatus) =>
					status.remaining().length === 0 && !status.posts().some(isPosted),
				(): NotDue => NotDue.create(),
			),
			Effect.matchEffect({
				onFailure: (): Effect.Effect<readonly Post[]> => Effect.succeed([]),
				onSuccess: (): Effect.Effect<readonly Post[]> =>
					poster.postReport(this.url, outcomeOf(this.assigned)).pipe(
						Effect.match({
							onSuccess: (): readonly Post[] => [Posted.create()],
							onFailure: (hostError: HostError): readonly Post[] => [hostError],
						}),
					),
			}),
		);
	}

	spawnedBy(agent: Agent): Effect.Effect<Review, NotStarted> {
		return Effect.forEach(
			this.assigned,
			([, assignment]: Assigned): Effect.Effect<Assignment, NotStarted> =>
				agent.spawn(assignment),
		).pipe(Effect.map((): Review => this));
	}

	dismissedBy(agent: Agent): Effect.Effect<Review> {
		return Effect.forEach(
			this.assigned.filter(
				([, assignment]: Assigned) =>
					assignment.ledger().remaining().length === 0,
			),
			([, assignment]: Assigned): Effect.Effect<Assignment> =>
				agent.terminate(assignment),
		).pipe(Effect.map((): Review => this));
	}
}

export type { Recorded };
export { Review };
