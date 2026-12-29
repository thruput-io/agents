import { Effect } from "effect";
import {
	type LedgerAnchorOutput,
	PendingThreadStatus,
	ResolvedThreadStatus,
	type ReviewThreadRecordOutput,
	type ThreadCommentOutput,
	type ThreadManifestOutput,
} from "../generated/domain/domain.g.ts";
import { NotValid } from "./errors.ts";

interface ThreadManifestTarget {
	readonly acceptThreads: (manifest: ThreadManifestOutput) => void;
}

interface ActiveAnchorTarget {
	readonly acceptActiveAnchor: (anchor: LedgerAnchorOutput) => void;
}

const freezeComment = (comment: ThreadCommentOutput): ThreadCommentOutput =>
	Object.freeze({ author: comment.author, body: comment.body });

const freezeAnchor = (anchor: LedgerAnchorOutput): LedgerAnchorOutput =>
	Object.freeze({ ...anchor });

const freezeRecord = (
	record: ReviewThreadRecordOutput,
): ReviewThreadRecordOutput => {
	const anchor = freezeAnchor(record.anchor);
	if (
		record.status === PendingThreadStatus.enum.open ||
		record.status === PendingThreadStatus.enum.authorClosed
	) {
		const comments = record.comments.map(freezeComment);
		Object.freeze(comments);
		return Object.freeze({
			status: record.status,
			id: record.id,
			ruleId: record.ruleId,
			anchor,
			revisit: record.revisit,
			comments,
		});
	}
	return Object.freeze({
		status: record.status,
		id: record.id,
		ruleId: record.ruleId,
		anchor,
	});
};

const freezeManifest = (
	manifest: ThreadManifestOutput,
): ThreadManifestOutput => {
	const threads = manifest.threads.map(freezeRecord);
	Object.freeze(threads);
	return Object.freeze({ threads });
};

const checkRecordReady = (
	record: ReviewThreadRecordOutput,
): Effect.Effect<void, NotValid> => {
	if (
		record.status === PendingThreadStatus.enum.open ||
		record.status === PendingThreadStatus.enum.authorClosed
	) {
		return Effect.fail(NotValid);
	}
	return Effect.void;
};

const emitActiveAnchor = (
	record: ReviewThreadRecordOutput,
	target: ActiveAnchorTarget,
): void => {
	if (
		record.status !== ResolvedThreadStatus.enum.settled &&
		record.status !== ResolvedThreadStatus.enum.capped
	) {
		target.acceptActiveAnchor(record.anchor);
	}
};

const createEmptyManifest = (): ThreadManifestOutput => {
	const threads = Array.of<ReviewThreadRecordOutput>();
	Object.freeze(threads);
	return Object.freeze({ threads });
};

const EMPTY_MANIFEST: ThreadManifestOutput = createEmptyManifest();

class ReviewThreads {
	private readonly manifest: ThreadManifestOutput;

	private constructor(manifest: ThreadManifestOutput) {
		this.manifest = freezeManifest(manifest);
		Object.freeze(this);
	}

	static of(manifest: ThreadManifestOutput): ReviewThreads {
		return new ReviewThreads(manifest);
	}

	static empty(): ReviewThreads {
		return new ReviewThreads(EMPTY_MANIFEST);
	}

	deliverTo(target: ThreadManifestTarget): void {
		target.acceptThreads(this.manifest);
	}

	deliverActiveAnchorsTo(target: ActiveAnchorTarget): void {
		for (const record of this.manifest.threads) {
			emitActiveAnchor(record, target);
		}
	}

	ensureReadyForDispatch(): Effect.Effect<void, NotValid> {
		return Effect.forEach(this.manifest.threads, checkRecordReady).pipe(
			Effect.asVoid,
		);
	}
}

export { ReviewThreads };
