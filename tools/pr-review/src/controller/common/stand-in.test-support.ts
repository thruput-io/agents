import { Effect } from "effect";
import type { Acknowledgement } from "../../domain/acknowledgement.ts";
import type { Agent } from "../../domain/agent.ts";
import { Archive } from "../../domain/archive.ts";
import type { Assignment } from "../../domain/assignment.ts";
import { Back } from "../../domain/back.ts";
import { Change } from "../../domain/change.ts";
import { Forward } from "../../domain/forward.ts";
import { History } from "../../domain/history.ts";
import type { Host, NotReviewable } from "../../domain/host.ts";
import type { HostError } from "../../domain/host-error.ts";
import { NoReview } from "../../domain/no-review.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { Page } from "../../domain/page.ts";
import type { Outcome } from "../../domain/posting.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Recorded, Review } from "../../domain/review.ts";
import type { ReviewStore } from "../../domain/review-store.ts";
import type { Rule } from "../../domain/rule.ts";
import type { Rules } from "../../domain/rules.ts";
import {
	acknowledgementSample,
	glossarySample,
	pageSample,
	probeSample,
	ruleSample,
	sessionSample,
	taskSample,
	urlSample,
} from "../../domain/sample.test-support.ts";
import type { Session } from "../../domain/session.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type { Probes } from "../../domain/task.ts";

const probe: Probe = probeSample("probe-1");
const purpose: Rule = ruleSample("Stated purpose");
const unused: Rule = ruleSample("Delete unused");
const sent: Acknowledgement = acknowledgementSample();
const forward: Forward = Forward.create();
const back: Back = Back.create();
const session: Session = sessionSample();
const change: Change = Change.of(urlSample(), session, [pageSample()]);
const rules: Rules = {
	probesIn: (): Probes => [taskSample(probe, [purpose, unused])],
	probesBeside: (): Probes => [taskSample(probe, [purpose, unused])],
	glossary: glossarySample,
};

const emptyZip = Archive.of(new Uint8Array());

const host: Host = {
	canHandle: (to: TargetUrl): Effect.Effect<TargetUrl> => Effect.succeed(to),
	getChange: (to: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.succeed({
			readArchives: () => Effect.succeed([to, emptyZip, emptyZip]),
		}),
	postReport: (
		_to: TargetUrl,
		outcome: Outcome,
	): Effect.Effect<Outcome, HostError> => Effect.succeed(outcome),
};

const agent: Agent = {
	spawn: (assignment: Assignment): Effect.Effect<Assignment> =>
		Effect.succeed(assignment),
	terminate: (assignment: Assignment): Effect.Effect<Assignment> =>
		Effect.succeed(assignment),
};

interface SavedStart {
	readonly url: TargetUrl;
	readonly pages: readonly Page[];
	readonly probes: Probes;
}

type Step = readonly [Probe, Recorded];

const startOf = (review: Review): SavedStart =>
	review.started(
		(url: TargetUrl, pages: readonly Page[], probes: Probes): SavedStart => ({
			url,
			pages,
			probes,
		}),
	);

const currentReview = (
	starts: readonly SavedStart[],
	steps: readonly Step[],
): Effect.Effect<Review, NoReview> =>
	Effect.fromNullishOr(starts.at(-1)).pipe(
		Effect.map(
			({ url, pages, probes }: SavedStart): Review =>
				steps
					.reduce(
						(history: History, [holder, recorded]: Step): History =>
							history.after(holder, recorded),
						History.of(url, pages, []),
					)
					.reviewOf(probes),
		),
		Effect.mapError((): NoReview => NoReview.create()),
	);

const emptyStore = (): ReviewStore => {
	const starts: SavedStart[] = [];
	const steps: Step[] = [];
	const current = (): Effect.Effect<Review, NoReview> =>
		currentReview(starts, steps);

	return {
		save: (_workdir: Session, review: Review): Effect.Effect<Review> =>
			Effect.sync((): Review => {
				starts.push(startOf(review));

				return review;
			}),
		inWorkdir: current,
		ofProbe: (holder: Probe): Effect.Effect<Assignment, NoReview> =>
			current().pipe(
				Effect.flatMap((review: Review) => review.assignmentOf(holder)),
			),
		append: (
			holder: Probe,
			recorded: Recorded,
		): Effect.Effect<Review, NoReview> =>
			Effect.sync((): void => {
				steps.push([holder, recorded]);
			}).pipe(Effect.flatMap(current)),
	};
};

const storeWithReview = (): ReviewStore => {
	const store: ReviewStore = emptyStore();

	Effect.runSync(store.save(session, change.review(rules)));

	return store;
};

export {
	agent,
	back,
	emptyStore,
	forward,
	host,
	probe,
	purpose,
	sent,
	storeWithReview,
	unused,
};
