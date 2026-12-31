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
	) => Effect.Effect<ThreadOperation, HostError>;
	readonly reopenThread: (
		id: ThreadIdOutput,
	) => Effect.Effect<ThreadOperation, HostError>;
	readonly verifyLink: (
		link: LinkReferenceOutput,
	) => Effect.Effect<ThreadOperation, HostError>;
}

interface ThreadOperationPort {
	readonly applyThreadOperation: (
		operation: ThreadOperation,
		session: Session,
	) => Effect.Effect<ThreadOperation, HostError | UnknownFormat>;
}

interface OperationStep {
	readonly execute: (
		handler: HostThreadHandler,
	) => Effect.Effect<ThreadOperation, HostError>;
	readonly applyVia: (
		port: ThreadOperationPort,
		op: ThreadOperation,
		session: Session,
	) => Effect.Effect<ThreadOperation, HostError | UnknownFormat>;
	readonly unsupported: () => Effect.Effect<ThreadOperation, HostError>;
}

const failUnsupported = (): Effect.Effect<ThreadOperation, HostError> =>
	Effect.fail(HostError);

const sendToPort = (
	port: ThreadOperationPort,
	op: ThreadOperation,
	session: Session,
): Effect.Effect<ThreadOperation, HostError | UnknownFormat> =>
	port.applyThreadOperation(op, session);

class ThreadOperation {
	private readonly step: OperationStep;

	private constructor(step: OperationStep) {
		this.step = Object.freeze(step);
		Object.freeze(this);
	}

	static none(): ThreadOperation {
		const op: ThreadOperation = new ThreadOperation({
			execute: (): Effect.Effect<ThreadOperation, HostError> =>
				Effect.succeed(op),
			applyVia: (): Effect.Effect<ThreadOperation, HostError> =>
				Effect.succeed(op),
			unsupported: (): Effect.Effect<ThreadOperation, HostError> =>
				Effect.succeed(op),
		});
		return op;
	}

	static resolve(id: ThreadIdOutput): ThreadOperation {
		return new ThreadOperation({
			execute: (
				handler: HostThreadHandler,
			): Effect.Effect<ThreadOperation, HostError> => handler.resolveThread(id),
			applyVia: sendToPort,
			unsupported: failUnsupported,
		});
	}

	static reopen(id: ThreadIdOutput): ThreadOperation {
		return new ThreadOperation({
			execute: (
				handler: HostThreadHandler,
			): Effect.Effect<ThreadOperation, HostError> => handler.reopenThread(id),
			applyVia: sendToPort,
			unsupported: failUnsupported,
		});
	}

	static verifyLink(link: LinkReferenceOutput): ThreadOperation {
		return new ThreadOperation({
			execute: (
				handler: HostThreadHandler,
			): Effect.Effect<ThreadOperation, HostError> => handler.verifyLink(link),
			applyVia: sendToPort,
			unsupported: failUnsupported,
		});
	}

	executeOn(
		handler: HostThreadHandler,
	): Effect.Effect<ThreadOperation, HostError> {
		return this.step.execute(handler);
	}

	applyVia(
		port: ThreadOperationPort,
		session: Session,
	): Effect.Effect<ThreadOperation, HostError | UnknownFormat> {
		return this.step.applyVia(port, this, session);
	}

	unsupported(): Effect.Effect<ThreadOperation, HostError> {
		return this.step.unsupported();
	}
}

export type { ThreadOperationPort };
export { ThreadOperation };
