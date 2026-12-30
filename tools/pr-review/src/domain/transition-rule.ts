import { Effect } from "effect";
import {
	type PendingThreadRecordOutput,
	PendingThreadStatus,
	type ReconcileChoiceOutput,
	ResolvedThreadStatus,
	RevisitStage,
	SimpleReconcileOutcome,
	VerifyLinkChoice,
} from "../generated/domain/domain.g.ts";
import { type HostError, NotValid, type UnknownFormat } from "./errors.ts";
import type { Session } from "./session.ts";
import {
	ThreadOperation,
	type ThreadOperationPort,
} from "./thread-operation.ts";

const allowsEntry = (
	entry: PendingThreadRecordOutput,
	expected: PendingThreadStatus,
	next: ResolvedThreadStatus,
): Effect.Effect<void, NotValid> => {
	if (entry.status !== expected) {
		return Effect.fail(NotValid);
	}
	if (
		expected === PendingThreadStatus.enum.authorClosed &&
		next === ResolvedThreadStatus.enum.retained &&
		entry.revisit !== RevisitStage.enum.firstRevisit
	) {
		return Effect.fail(NotValid);
	}
	if (
		expected === PendingThreadStatus.enum.authorClosed &&
		next === ResolvedThreadStatus.enum.capped &&
		entry.revisit !== RevisitStage.enum.reopenCapped
	) {
		return Effect.fail(NotValid);
	}
	return Effect.void;
};

class TransitionRule {
	private readonly expected: PendingThreadStatus;
	private readonly op: ThreadOperation;
	private readonly next: ResolvedThreadStatus;

	private constructor(
		expected: PendingThreadStatus,
		op: ThreadOperation,
		next: ResolvedThreadStatus,
	) {
		this.expected = expected;
		this.op = op;
		this.next = next;
		Object.freeze(this);
	}

	static of(choice: ReconcileChoiceOutput): TransitionRule {
		if (choice.outcome === VerifyLinkChoice.shape.outcome.value) {
			return new TransitionRule(
				PendingThreadStatus.enum.authorClosed,
				ThreadOperation.verifyLink(choice.link),
				ResolvedThreadStatus.enum.settled,
			);
		}
		if (choice.outcome === SimpleReconcileOutcome.enum.resolved) {
			return new TransitionRule(
				PendingThreadStatus.enum.open,
				ThreadOperation.resolve(choice.id),
				ResolvedThreadStatus.enum.settled,
			);
		}
		if (choice.outcome === SimpleReconcileOutcome.enum.retained) {
			return new TransitionRule(
				PendingThreadStatus.enum.open,
				ThreadOperation.none(),
				ResolvedThreadStatus.enum.retained,
			);
		}
		if (choice.outcome === SimpleReconcileOutcome.enum.reopen) {
			return new TransitionRule(
				PendingThreadStatus.enum.authorClosed,
				ThreadOperation.reopen(choice.id),
				ResolvedThreadStatus.enum.retained,
			);
		}
		return new TransitionRule(
			PendingThreadStatus.enum.authorClosed,
			ThreadOperation.none(),
			ResolvedThreadStatus.enum.capped,
		);
	}

	apply(
		entry: PendingThreadRecordOutput,
		session: Session,
		host: ThreadOperationPort,
	): Effect.Effect<ResolvedThreadStatus, NotValid | HostError | UnknownFormat> {
		return allowsEntry(entry, this.expected, this.next).pipe(
			Effect.flatMap(() => this.op.applyVia(host, session)),
			Effect.as(this.next),
		);
	}
}

Object.freeze(TransitionRule);

export { TransitionRule };
