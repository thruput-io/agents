import { Effect, Match } from "effect";
import { Acknowledgement } from "./acknowledgement.ts";
import { Back } from "./back.ts";
import { Forward } from "./forward.ts";
import { HostError } from "./host-error.ts";
import { NoReview } from "./no-review.ts";
import type { Page } from "./page.ts";
import type { Post } from "./post.ts";
import { Posted } from "./posted.ts";
import type { Probe } from "./probe.ts";
import { ProbeProgress, type ProbeSnapshot } from "./probe-progress.ts";
import { type Recorded, Review } from "./review.ts";
import type { TargetUrl } from "./target-url.ts";
import type { Probes } from "./task.ts";
import { Verdict } from "./verdict.ts";

const isPost = (recorded: Recorded): recorded is Post =>
	recorded instanceof Posted || recorded instanceof HostError;
const isAcknowledgement = (recorded: Recorded): recorded is Acknowledgement =>
	recorded instanceof Acknowledgement;
const isVerdict = (recorded: Recorded): recorded is Verdict =>
	recorded instanceof Verdict;
const isForward = (recorded: Recorded): recorded is Forward =>
	recorded instanceof Forward;
const isBack = (recorded: Recorded): recorded is Back =>
	recorded instanceof Back;

const updatedProgress = (
	current: ProbeProgress,
	recorded: Recorded,
	pages: readonly Page[],
): ProbeProgress =>
	Match.value(recorded).pipe(
		Match.when(
			isAcknowledgement,
			(): ProbeProgress => current.withAcknowledgement(),
		),
		Match.when(
			isVerdict,
			(verdict: Verdict): ProbeProgress => current.withVerdict(verdict),
		),
		Match.when(isForward, (): ProbeProgress => current.withForward(pages)),
		Match.when(isBack, (): ProbeProgress => current.withBack()),
		Match.when(isPost, (): ProbeProgress => current),
		Match.exhaustive,
	);

const existingProgress = (
	probe: Probe,
	probes: readonly ProbeSnapshot[],
): ProbeProgress => {
	const [found] = probe.selectFrom(probes);

	if (found === undefined) {
		return ProbeProgress.unacknowledged();
	}

	return found;
};

class History {
	private readonly url: TargetUrl;
	private readonly pages: readonly Page[];
	private readonly heldPosts: readonly Post[];
	private readonly probes: readonly ProbeSnapshot[];

	private constructor([url, pages, posts, probes]: readonly [
		TargetUrl,
		readonly Page[],
		readonly Post[],
		readonly ProbeSnapshot[],
	]) {
		this.url = url;
		this.pages = pages;
		this.heldPosts = posts;
		this.probes = probes;
		Object.freeze(this);
	}

	static of(
		url: TargetUrl,
		pages: readonly Page[],
		posts: readonly Post[],
	): History {
		return new History([url, pages, posts, []]);
	}

	withProbes(probes: readonly ProbeSnapshot[]): History {
		return new History([this.url, this.pages, this.heldPosts, probes]);
	}

	after(probe: Probe, recorded: Recorded): History {
		if (isPost(recorded)) {
			return new History([
				this.url,
				this.pages,
				[...this.heldPosts, recorded],
				this.probes,
			]);
		}

		const current = existingProgress(probe, this.probes);
		const next = updatedProgress(current, recorded, this.pages);
		const others = this.probes.filter(
			([other]: ProbeSnapshot) =>
				probe.selectFrom([[other, other]]).length === 0,
		);

		return new History([
			this.url,
			this.pages,
			this.heldPosts,
			[...others, [probe, next]],
		]);
	}

	reviewOf(probes: Probes): Review {
		return Review.restored([
			this.url,
			this.pages,
			probes,
			this.heldPosts,
			this.probes,
		]);
	}

	posts(): readonly Post[] {
		return this.heldPosts;
	}

	progressOf(probe: Probe): Effect.Effect<ProbeProgress, NoReview> {
		return Effect.fromNullishOr(probe.selectFrom(this.probes)[0]).pipe(
			Effect.mapError((): NoReview => NoReview.create()),
		);
	}
}

export { History };
