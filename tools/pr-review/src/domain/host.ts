import { Effect } from "effect";
import type {
	LinkReferenceOutput,
	ThreadIdOutput,
} from "../generated/domain/domain.g.ts";
import {
	HostError,
	type Refused,
	type TooLarge,
	type UnknownFormat,
} from "./errors.ts";
import type { PackagedChange } from "./packaged-change.ts";
import type { Review } from "./review.ts";
import type { Session } from "./session.ts";
import type { TargetUrl } from "./target-url.ts";

type NotReviewable = UnknownFormat | TooLarge | Refused | HostError;

interface HostThreadHandler {
	readonly resolveThread: (
		id: ThreadIdOutput,
	) => Effect.Effect<void, HostError>;
	readonly reopenThread: (id: ThreadIdOutput) => Effect.Effect<void, HostError>;
	readonly verifyLink: (
		link: LinkReferenceOutput,
	) => Effect.Effect<void, HostError>;
}

interface OperationStep {
	readonly execute: (
		handler: HostThreadHandler,
	) => Effect.Effect<void, HostError>;
}

const unsupportedHandler: HostThreadHandler = {
	resolveThread: (): Effect.Effect<void, HostError> => Effect.fail(HostError),
	reopenThread: (): Effect.Effect<void, HostError> => Effect.fail(HostError),
	verifyLink: (): Effect.Effect<void, HostError> => Effect.fail(HostError),
};

class ThreadOperation {
	private readonly step: OperationStep;

	private constructor(step: OperationStep) {
		this.step = Object.freeze(step);
		Object.freeze(this);
	}

	static resolve(id: ThreadIdOutput): ThreadOperation {
		return new ThreadOperation({
			execute: (handler: HostThreadHandler): Effect.Effect<void, HostError> =>
				handler.resolveThread(id),
		});
	}

	static reopen(id: ThreadIdOutput): ThreadOperation {
		return new ThreadOperation({
			execute: (handler: HostThreadHandler): Effect.Effect<void, HostError> =>
				handler.reopenThread(id),
		});
	}

	static verifyLink(link: LinkReferenceOutput): ThreadOperation {
		return new ThreadOperation({
			execute: (handler: HostThreadHandler): Effect.Effect<void, HostError> =>
				handler.verifyLink(link),
		});
	}

	executeOn(handler: HostThreadHandler): Effect.Effect<void, HostError> {
		return this.step.execute(handler);
	}

	unsupported(): Effect.Effect<void, HostError> {
		return this.step.execute(unsupportedHandler);
	}
}

interface Host {
	getChange: (url: TargetUrl) => Effect.Effect<PackagedChange, NotReviewable>;
	postReport: (
		session: Session,
		review: Review,
	) => Effect.Effect<Review, HostError>;
	applyThreadOperation: (
		operation: ThreadOperation,
		session: Session,
	) => Effect.Effect<void, HostError | UnknownFormat>;
}

export type { Host, NotReviewable };
export { ThreadOperation };
