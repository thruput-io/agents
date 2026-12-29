import type { Archive } from "./archive.ts";
import {
	ChangeSnapshots,
	type ChangeSnapshotsTarget,
} from "./change-snapshots.ts";
import {
	type PriorArchiveTarget,
	PriorReview,
	type ReviewThreadsTarget,
} from "./prior-review.ts";
import { ReviewThreads } from "./review-threads.ts";
import type { TargetUrl } from "./target-url.ts";

class PackagedChange {
	private readonly snapshots: ChangeSnapshots;
	private readonly prior: PriorReview | ReviewThreads;

	private constructor(
		snapshots: ChangeSnapshots,
		prior: PriorReview | ReviewThreads,
	) {
		this.snapshots = snapshots;
		this.prior = prior;
		Object.freeze(this);
	}

	static of(url: TargetUrl, base: Archive, head: Archive): PackagedChange {
		return new PackagedChange(
			ChangeSnapshots.of(url, base, head),
			ReviewThreads.empty(),
		);
	}

	withPrior(prior: PriorReview): PackagedChange {
		return new PackagedChange(this.snapshots, prior);
	}

	deliverSnapshotsTo(target: ChangeSnapshotsTarget): void {
		this.snapshots.deliverTo(target);
	}

	deliverPriorArchiveTo(target: PriorArchiveTarget): void {
		if (this.prior instanceof PriorReview) {
			this.prior.deliverPriorArchiveTo(target);
		}
	}

	deliverThreadsTo(target: ReviewThreadsTarget): void {
		if (this.prior instanceof PriorReview) {
			this.prior.deliverThreadsTo(target);
			return;
		}
		target.acceptReviewThreads(this.prior);
	}
}

export { PackagedChange };
