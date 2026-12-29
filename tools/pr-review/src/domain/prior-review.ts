import type { Archive } from "./archive.ts";
import type { ReviewThreads } from "./review-threads.ts";

interface PriorArchiveTarget {
	readonly acceptPriorArchive: (priorHead: Archive) => void;
}

interface ReviewThreadsTarget {
	readonly acceptReviewThreads: (threads: ReviewThreads) => void;
}

class PriorReview {
	private readonly priorHead: Archive;
	private readonly threads: ReviewThreads;

	private constructor(priorHead: Archive, threads: ReviewThreads) {
		this.priorHead = priorHead;
		this.threads = threads;
		Object.freeze(this);
	}

	static of(priorHead: Archive, threads: ReviewThreads): PriorReview {
		return new PriorReview(priorHead, threads);
	}

	deliverPriorArchiveTo(target: PriorArchiveTarget): void {
		target.acceptPriorArchive(this.priorHead);
	}

	deliverThreadsTo(target: ReviewThreadsTarget): void {
		target.acceptReviewThreads(this.threads);
	}
}

export type { PriorArchiveTarget, ReviewThreadsTarget };
export { PriorReview };
