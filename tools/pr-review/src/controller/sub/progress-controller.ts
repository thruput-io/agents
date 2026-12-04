import { Effect } from "effect";
import type {
	Acknowledgement,
	Agent,
	Assignment,
	Host,
	HostError,
	Instructions,
	NoReview,
	NotAcknowledged,
	NotAssigned,
	Outcome,
	Post,
	Probe,
	Review,
	ReviewStore,
	Rule,
	TargetUrl,
	Verdict,
} from "../../domain/index.ts";

type Standing = Effect.Effect<readonly Rule[], NoReview | Instructions>;

class ProgressController {
	private readonly host: Host;
	private readonly store: ReviewStore;
	private readonly agent: Agent;

	private constructor(host: Host, store: ReviewStore, agent: Agent) {
		this.host = host;
		this.store = store;
		this.agent = agent;
	}

	static over(
		host: Host,
		store: ReviewStore,
		agent: Agent,
	): ProgressController {
		return new ProgressController(host, store, agent);
	}

	standing(probe: Probe): Standing {
		return this.store
			.ofProbe(probe)
			.pipe(
				Effect.flatMap(
					(
						assignment: Assignment,
					): Effect.Effect<readonly Rule[], Instructions> =>
						assignment.standing(),
				),
			);
	}

	ack(probe: Probe, sent: Acknowledgement): Standing {
		return this.store
			.append(probe, sent)
			.pipe(Effect.flatMap((): Standing => this.standing(probe)));
	}

	report(
		probe: Probe,
		verdict: Verdict,
	): Effect.Effect<
		readonly Rule[],
		NoReview | NotAcknowledged | NotAssigned | Instructions
	> {
		return this.store.ofProbe(probe).pipe(
			Effect.flatMap(
				(
					assignment: Assignment,
				): Effect.Effect<Verdict, NotAcknowledged | NotAssigned> =>
					assignment.accept(verdict),
			),
			Effect.flatMap(
				(assigned: Verdict): Effect.Effect<Review, NoReview> =>
					this.store.append(probe, assigned),
			),
			Effect.flatMap(
				(review: Review): Effect.Effect<readonly Review[], NoReview> =>
					this.concluded(probe, review),
			),
			Effect.flatMap((): Standing => this.standing(probe)),
		);
	}

	private postIfDue(review: Review): Effect.Effect<readonly Post[]> {
		return review.readyToPost().pipe(
			Effect.matchEffect({
				onFailure: (): Effect.Effect<readonly Post[]> => Effect.succeed([]),
				onSuccess: ([url, outcome, posted]: readonly [
					TargetUrl,
					Outcome,
					Post,
				]) =>
					this.host.postReport(url, outcome).pipe(
						Effect.match({
							onSuccess: (): readonly Post[] => [posted],
							onFailure: (hostError: HostError): readonly Post[] => [hostError],
						}),
					),
			}),
		);
	}

	private concluded(
		probe: Probe,
		review: Review,
	): Effect.Effect<readonly Review[], NoReview> {
		return this.postIfDue(review).pipe(
			Effect.flatMap(
				(posts: readonly Post[]): Effect.Effect<readonly Review[], NoReview> =>
					Effect.forEach(
						posts,
						(post: Post): Effect.Effect<Review, NoReview> =>
							this.store.append(probe, post),
					),
			),
			Effect.flatMap(
				(appended: readonly Review[]): Effect.Effect<readonly Review[]> =>
					Effect.forEach(
						[review, ...appended].reverse().slice(0, 1),
						(latest: Review): Effect.Effect<Review> =>
							latest.dismissedBy(this.agent),
					),
			),
		);
	}
}

export { ProgressController };
