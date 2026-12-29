import { Effect } from "effect";
import type {
	LinkReferenceOutput,
	ThreadIdOutput,
	ThreadManifestOutput,
} from "../generated/domain/domain.g.ts";
import { HostError, type NotValid, type UnknownFormat } from "./errors.ts";
import type { Session } from "./session.ts";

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

interface ThreadOperationPort {
	readonly applyThreadOperation: (
		operation: ThreadOperation,
		session: Session,
	) => Effect.Effect<void, HostError | UnknownFormat>;
}

interface ReconciliationChoice {
	readonly applyTo: (
		manifest: ThreadManifestOutput,
		session: Session,
		host: ThreadOperationPort,
	) => Effect.Effect<
		ThreadManifestOutput,
		NotValid | HostError | UnknownFormat
	>;
}

export type { ReconciliationChoice, ThreadOperationPort };
export { ThreadOperation };
