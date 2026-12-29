import { Effect } from "effect";
import {
	type LedgerAnchorOutput,
	type PendingThreadRecordOutput,
	PendingThreadStatus,
	type PendingThreadsManifestOutput,
	type ReconciledThreadRecordOutput,
	ResolvedThreadStatus,
	type ReviewThreadRecordOutput,
	type ThreadCommentOutput,
	type ThreadIdOutput,
	type ThreadManifestOutput,
} from "../generated/domain/domain.g.ts";
import { type HostError, NotValid, type UnknownFormat } from "./errors.ts";
import type { Session } from "./session.ts";
import type { ThreadOperationPort } from "./thread-operation.ts";

interface ThreadManifestTarget {
	readonly acceptThreads: (manifest: ThreadManifestOutput) => void;
}

interface PendingThreadsTarget {
	readonly acceptPendingThreads: (
		pending: PendingThreadsManifestOutput,
	) => void;
}

interface ActiveAnchorTarget {
	readonly acceptActiveAnchor: (anchor: LedgerAnchorOutput) => void;
}

interface PendingRecordTransform {
	readonly transform: (
		entry: PendingThreadRecordOutput,
	) => Effect.Effect<
		ReconciledThreadRecordOutput,
		NotValid | HostError | UnknownFormat
	>;
}

interface ReconcileRequest {
	readonly reconcileIn: (
		threads: ReviewThreads,
		session: Session,
		host: ThreadOperationPort,
	) => Effect.Effect<ReviewThreads, NotValid | HostError | UnknownFormat>;
}

const freezeComment = (comment: ThreadCommentOutput): ThreadCommentOutput =>
	Object.freeze({ author: comment.author, body: comment.body });

const freezeRecord = (
	record: ReviewThreadRecordOutput,
): ReviewThreadRecordOutput => {
	const anchor = Object.freeze({ ...record.anchor });
	if (
		record.status === PendingThreadStatus.enum.open ||
		record.status === PendingThreadStatus.enum.authorClosed
	) {
		const comments = record.comments.map(freezeComment);
		Object.freeze(comments);
		return Object.freeze({ ...record, anchor, comments });
	}
	return Object.freeze({ ...record, anchor });
};

const freezeManifest = (
	manifest: ThreadManifestOutput,
): ThreadManifestOutput => {
	const threads = manifest.threads.map(freezeRecord);
	Object.freeze(threads);
	return Object.freeze({ threads });
};

const extractPending = (
	manifest: ThreadManifestOutput,
): PendingThreadsManifestOutput => {
	const threads = manifest.threads.flatMap((record) => {
		if (
			record.status === PendingThreadStatus.enum.open ||
			record.status === PendingThreadStatus.enum.authorClosed
		) {
			return Array.of(record);
		}
		return Array.of<PendingThreadRecordOutput>();
	});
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

const selectPending = (
	record: ReviewThreadRecordOutput,
	id: ThreadIdOutput,
): Effect.Effect<PendingThreadRecordOutput, NotValid> => {
	if (
		(record.status === PendingThreadStatus.enum.open ||
			record.status === PendingThreadStatus.enum.authorClosed) &&
		record.id === id
	) {
		return Effect.succeed(record);
	}
	return Effect.fail(NotValid);
};

const replaceRecord = (
	item: ReviewThreadRecordOutput,
	next: ReconciledThreadRecordOutput,
): ReviewThreadRecordOutput => {
	if (item.id === next.id) {
		return next;
	}
	return item;
};

const EMPTY_MANIFEST: ThreadManifestOutput = freezeManifest({
	threads: Array.of<ReviewThreadRecordOutput>(),
});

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

	static replacePending(
		threads: ReviewThreads,
		id: ThreadIdOutput,
		step: PendingRecordTransform,
	): Effect.Effect<ReviewThreads, NotValid | HostError | UnknownFormat> {
		return Effect.firstSuccessOf(
			threads.manifest.threads.map((item) => selectPending(item, id)),
		).pipe(
			Effect.mapError((): NotValid => NotValid),
			Effect.flatMap((entry) => step.transform(entry)),
			Effect.map(
				(next) =>
					new ReviewThreads({
						threads: threads.manifest.threads.map((item) =>
							replaceRecord(item, next),
						),
					}),
			),
		);
	}

	deliverTo(target: ThreadManifestTarget): void {
		target.acceptThreads(this.manifest);
	}

	deliverPendingTo(target: PendingThreadsTarget): void {
		target.acceptPendingThreads(extractPending(this.manifest));
	}

	deliverActiveAnchorsTo(target: ActiveAnchorTarget): void {
		for (const record of this.manifest.threads) {
			if (
				record.status !== ResolvedThreadStatus.enum.settled &&
				record.status !== ResolvedThreadStatus.enum.capped
			) {
				target.acceptActiveAnchor(record.anchor);
			}
		}
	}

	ensureReadyForDispatch(): Effect.Effect<void, NotValid> {
		return Effect.forEach(this.manifest.threads, checkRecordReady).pipe(
			Effect.asVoid,
		);
	}
}

export type { PendingThreadsTarget, ReconcileRequest };
export { ReviewThreads };
