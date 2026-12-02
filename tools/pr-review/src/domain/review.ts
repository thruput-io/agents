import { Effect } from "effect";
import type { Agent } from "./agent.ts";
import { Assignment, type Entry } from "./assignment.ts";
import { HostError } from "./host-error.ts";
import { NoReview } from "./no-review.ts";
import { NotDue } from "./not-due.ts";
import type { NotStarted } from "./not-started.ts";
import type { Page } from "./page.ts";
import type { Post } from "./post.ts";
import { Posted } from "./posted.ts";
import { Outcome, type Poster } from "./posting.ts";
import type { Probe } from "./probe.ts";
import { ReviewStatus } from "./review-status.ts";
import type { Rule } from "./rule.ts";
import type { TargetUrl } from "./target-url.ts";
import type { Probes, Task } from "./task.ts";

type Recorded = Entry | Post;

type Happened = readonly [Probe, Recorded];

type Assigned = readonly [Probe, Assignment];

const isPost = (recorded: Recorded): recorded is Post =>
	recorded instanceof Posted || recorded instanceof HostError;
const isEntry = (recorded: Recorded): recorded is Entry => !isPost(recorded);
const isPosted = (post: Post): post is Posted => post instanceof Posted;

const entriesFor = (
	probe: Probe,
	happened: readonly Happened[],
): readonly Entry[] => probe.selectFrom(happened).filter(isEntry);

const postsIn = (happened: readonly Happened[]): readonly Post[] =>
	happened.map(([, recorded]: Happened): Recorded => recorded).filter(isPost);

const outcomeOf = (assigned: readonly Assigned[]): Outcome =>
	Outcome.of(
		assigned.flatMap(([, assignment]: Assigned) =>
			assignment.ledger().verdicts(),
		),
	);

const assignedOf = (
	pages: readonly Page[],
	probes: Probes,
	happened: readonly Happened[],
): readonly Assigned[] =>
	probes.map(
		(task: Task): Assigned => [
			task.probe(),
			entriesFor(task.probe(), happened).reduce(
				(assignment: Assignment, entry: Entry): Assignment =>
					assignment.after(entry),
				Assignment.of(task, pages),
			),
		],
	);

class Review {
	private readonly url: TargetUrl;
	private readonly pages: readonly Page[];
	private readonly probes: Probes;
	private readonly assigned: readonly Assigned[];
	private readonly posts: readonly Post[];

	private constructor(url: TargetUrl, pages: readonly Page[], probes: Probes) {
		this.url = url;
		this.pages = pages;
		this.probes = probes;
		this.assigned = assignedOf(pages, probes, []);
		this.posts = [];
	}

	static of(url: TargetUrl, pages: readonly Page[], probes: Probes): Review {
		const created = new Review(url, pages, probes);
		Object.freeze(created);
		return created;
	}

	after(happened: readonly Happened[]): Review {
		const copy = new Review(this.url, this.pages, this.probes);
		Object.defineProperty(copy, "assigned", {
			value: assignedOf(this.pages, this.probes, happened),
		});
		Object.defineProperty(copy, "posts", { value: postsIn(happened) });
		Object.freeze(copy);
		return copy;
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
