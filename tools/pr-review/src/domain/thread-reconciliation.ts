import { Effect } from "effect";
import type {
	ReconcileChoiceOutput,
	ThreadIdOutput,
} from "../generated/domain/domain.g.ts";
import type { HostError, NotValid, UnknownFormat } from "./errors.ts";
import { ReviewThreads } from "./review-threads.ts";
import type { Session } from "./session.ts";
import type { ThreadOperationPort } from "./thread-operation.ts";
import { TransitionRule } from "./transition-rule.ts";

type HostFailure = HostError | UnknownFormat;

interface ThreadReconciliation {
	readonly reconcileIn: (
		threads: ReviewThreads,
		session: Session,
		host: ThreadOperationPort,
	) => Effect.Effect<ReviewThreads, NotValid | HostFailure>;
}

interface ThreadReconciliationFactory {
	readonly of: (choice: ReconcileChoiceOutput) => ThreadReconciliation;
}

class ThreadReconciliationImpl implements ThreadReconciliation {
	private readonly id: ThreadIdOutput;
	private readonly rule: TransitionRule;

	private constructor(id: ThreadIdOutput, rule: TransitionRule) {
		this.id = id;
		this.rule = rule;
		Object.freeze(this);
	}

	static of(choice: ReconcileChoiceOutput): ThreadReconciliation {
		return new ThreadReconciliationImpl(choice.id, TransitionRule.of(choice));
	}

	reconcileIn(
		threads: ReviewThreads,
		session: Session,
		host: ThreadOperationPort,
	): Effect.Effect<ReviewThreads, NotValid | HostFailure> {
		return ReviewThreads.findPending(threads, this.id).pipe(
			Effect.flatMap((entry) =>
				this.rule
					.apply(entry, session, host)
					.pipe(
						Effect.map((status) =>
							ReviewThreads.withReconciled(threads, entry, status),
						),
					),
			),
		);
	}
}

const ThreadReconciliation: ThreadReconciliationFactory = Object.freeze({
	of: ThreadReconciliationImpl.of,
});

export { ThreadReconciliation };
