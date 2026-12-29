import type {
	ChangedFilesManifestOutput,
	PendingThreadsManifestOutput,
} from "../generated/domain/domain.g.ts";
import type { ReviewThreads } from "./review-threads.ts";
import type { Session } from "./session.ts";

interface PreparedReviewTarget {
	readonly acceptPrepared: (
		session: Session,
		changed: ChangedFilesManifestOutput,
		pending: PendingThreadsManifestOutput,
	) => void;
}

const freezeChanged = (
	changed: ChangedFilesManifestOutput,
): ChangedFilesManifestOutput => {
	const changedFiles = Array.from(changed.changedFiles);
	Object.freeze(changedFiles);
	return Object.freeze({ changedFiles });
};

class PreparedReview {
	private readonly session: Session;
	private readonly changed: ChangedFilesManifestOutput;
	private readonly threads: ReviewThreads;

	private constructor(
		session: Session,
		changed: ChangedFilesManifestOutput,
		threads: ReviewThreads,
	) {
		this.session = session;
		this.changed = freezeChanged(changed);
		this.threads = threads;
		Object.freeze(this);
	}

	static of(
		session: Session,
		changed: ChangedFilesManifestOutput,
		threads: ReviewThreads,
	): PreparedReview {
		return new PreparedReview(session, changed, threads);
	}

	deliverTo(target: PreparedReviewTarget): void {
		this.threads.deliverPendingTo({
			acceptPendingThreads: (pending: PendingThreadsManifestOutput): void => {
				target.acceptPrepared(this.session, this.changed, pending);
			},
		});
	}
}

export type { PreparedReviewTarget };
export { PreparedReview };
