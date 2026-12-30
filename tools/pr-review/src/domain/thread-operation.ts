import { Effect } from "effect";
import type {
	LinkReferenceOutput,
	ThreadIdOutput,
} from "../generated/domain/domain.g.ts";
import { HostError, type UnknownFormat } from "./errors.ts";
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

interface ThreadOperationPort {
	readonly applyThreadOperation: (
		operation: ThreadOperation,
		session: Session,
	) => Effect.Effect<void, HostError | UnknownFormat>;
}

interface OperationStep {
	readonly execute: (
		handler: HostThreadHandler,
	) => Effect.Effect<void, HostError>;
	readonly applyVia: (
		port: ThreadOperationPort,
		op: ThreadOperation,
		session: Session,
	) => Effect.Effect<void, HostError | UnknownFormat>;
}

const unsupportedHandler: HostThreadHandler = {
	resolveThread: (): Effect.Effect<void, HostError> => Effect.fail(HostError),
	reopenThread: (): Effect.Effect<void, HostError> => Effect.fail(HostError),
	verifyLink: (): Effect.Effect<void, HostError> => Effect.fail(HostError),
};

const sendToPort = (
	port: ThreadOperationPort,
	op: ThreadOperation,
	session: Session,
): Effect.Effect<void, HostError | UnknownFormat> =>
	port.applyThreadOperation(op, session);

class ThreadOperation {
	private readonly step: OperationStep;

	private constructor(step: OperationStep) {
		this.step = Object.freeze(step);
		Object.freeze(this);
	}

	static none(): ThreadOperation {
		return new ThreadOperation({
			execute: (): Effect.Effect<void, HostError> => Effect.void,
			applyVia: (): Effect.Effect<void, HostError> => Effect.void,
		});
	}

	static resolve(id: ThreadIdOutput): ThreadOperation {
		return new ThreadOperation({
			execute: (handler: HostThreadHandler): Effect.Effect<void, HostError> =>
				handler.resolveThread(id),
			applyVia: sendToPort,
		});
	}

	static reopen(id: ThreadIdOutput): ThreadOperation {
		return new ThreadOperation({
			execute: (handler: HostThreadHandler): Effect.Effect<void, HostError> =>
				handler.reopenThread(id),
			applyVia: sendToPort,
		});
	}

	static verifyLink(link: LinkReferenceOutput): ThreadOperation {
		return new ThreadOperation({
			execute: (handler: HostThreadHandler): Effect.Effect<void, HostError> =>
				handler.verifyLink(link),
			applyVia: sendToPort,
		});
	}

	executeOn(handler: HostThreadHandler): Effect.Effect<void, HostError> {
		return this.step.execute(handler);
	}

	applyVia(
		port: ThreadOperationPort,
		session: Session,
	): Effect.Effect<void, HostError | UnknownFormat> {
		return this.step.applyVia(port, this, session);
	}

	unsupported(): Effect.Effect<void, HostError> {
		return this.step.execute(unsupportedHandler);
	}
}

export type { ThreadOperationPort };
export { ThreadOperation };
