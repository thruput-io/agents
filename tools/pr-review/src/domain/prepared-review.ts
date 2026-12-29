import type { ChangedFilesManifestOutput } from "../generated/domain/domain.g.ts";
import type { Session } from "./session.ts";

interface PreparedReviewTarget {
	readonly acceptPrepared: (
		session: Session,
		changed: ChangedFilesManifestOutput,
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

	private constructor(session: Session, changed: ChangedFilesManifestOutput) {
		this.session = session;
		this.changed = freezeChanged(changed);
		Object.freeze(this);
	}

	static of(
		session: Session,
		changed: ChangedFilesManifestOutput,
	): PreparedReview {
		return new PreparedReview(session, changed);
	}

	deliverTo(target: PreparedReviewTarget): void {
		target.acceptPrepared(this.session, this.changed);
	}
}

export type { PreparedReviewTarget };
export { PreparedReview };
