import { Effect } from "effect";
import type {
	LinkReferenceOutput,
	ThreadIdOutput,
} from "../generated/domain/domain.g.ts";
import { HostError, type UnknownFormat } from "./errors.ts";
import type { Session } from "./session.ts";

type ThreadEffect = Effect.Effect<ThreadOperation, HostError>;

interface ThreadSink {
	readonly accept: (value: ThreadIdOutput) => ThreadEffect;
}

interface LinkSink {
	readonly accept: (value: LinkReferenceOutput) => ThreadEffect;
}

interface ThreadTarget {
	readonly deliverTarget: (sink: ThreadSink) => ThreadEffect;
}

interface ClosureLink {
	readonly deliverLink: (sink: LinkSink) => ThreadEffect;
}

interface HostThreadHandler {
	readonly resolveThread: (
		target: ThreadTarget,
	) => Effect.Effect<ThreadOperation, HostError>;
	readonly reopenThread: (
		target: ThreadTarget,
	) => Effect.Effect<ThreadOperation, HostError>;
	readonly verifyLink: (
		link: ClosureLink,
	) => Effect.Effect<ThreadOperation, HostError>;
}

interface ThreadOperationPort {
	readonly applyThreadOperation: (
		operation: ThreadOperation,
		session: Session,
	) => Effect.Effect<ThreadOperation, HostError | UnknownFormat>;
}

interface OperationStep {
	readonly execute: (handler: HostThreadHandler) => ThreadEffect;
	readonly applyVia: (
		port: ThreadOperationPort,
		operation: ThreadOperation,
		session: Session,
	) => Effect.Effect<ThreadOperation, HostError | UnknownFormat>;
}

class ThreadOperation {
	private readonly step: OperationStep;

	private constructor(step: OperationStep) {
		this.step = Object.freeze(step);
		Object.freeze(this);
	}

	private static wrapTarget(id: ThreadIdOutput): ThreadTarget {
		const deliverTarget = (sink: ThreadSink): ThreadEffect => sink.accept(id);
		return Object.freeze({ deliverTarget });
	}

	static none(): ThreadOperation {
		const operation: ThreadOperation = new ThreadOperation({
			execute: () => Effect.succeed(operation),
			applyVia: () => Effect.succeed(operation),
		});
		return operation;
	}

	static resolve(id: ThreadIdOutput): ThreadOperation {
		const target = ThreadOperation.wrapTarget(id);
		return new ThreadOperation({
			execute: (handler: HostThreadHandler): ThreadEffect =>
				handler.resolveThread(target),
			applyVia: ThreadOperation.forwardToPort,
		});
	}

	static reopen(id: ThreadIdOutput): ThreadOperation {
		const target = ThreadOperation.wrapTarget(id);
		return new ThreadOperation({
			execute: (handler: HostThreadHandler): ThreadEffect =>
				handler.reopenThread(target),
			applyVia: ThreadOperation.forwardToPort,
		});
	}

	static verifyLink(link: LinkReferenceOutput): ThreadOperation {
		const deliverLink = (sink: LinkSink): ThreadEffect => sink.accept(link);
		const closureLink: ClosureLink = Object.freeze({ deliverLink });
		return new ThreadOperation({
			execute: (handler: HostThreadHandler): ThreadEffect =>
				handler.verifyLink(closureLink),
			applyVia: ThreadOperation.forwardToPort,
		});
	}

	executeOn(handler: HostThreadHandler): ThreadEffect {
		return this.step.execute(handler);
	}

	applyVia(
		port: ThreadOperationPort,
		session: Session,
	): Effect.Effect<ThreadOperation, HostError | UnknownFormat> {
		return this.step.applyVia(port, this, session);
	}

	unsupported(): ThreadEffect {
		return this.step.execute({
			resolveThread: ThreadOperation.rejectOperation,
			reopenThread: ThreadOperation.rejectOperation,
			verifyLink: ThreadOperation.rejectOperation,
		});
	}

	private static rejectOperation(): ThreadEffect {
		return Effect.fail(HostError);
	}

	private static forwardToPort(
		port: ThreadOperationPort,
		operation: ThreadOperation,
		session: Session,
	): Effect.Effect<ThreadOperation, HostError | UnknownFormat> {
		return port.applyThreadOperation(operation, session);
	}
}

export type { ThreadOperationPort };
export { ThreadOperation };
