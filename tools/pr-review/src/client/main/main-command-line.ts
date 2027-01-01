import { Effect } from "effect";
import { decode as decodeDispatch } from "../../codecs/main/dispatch-request.ts";
import { decode as decodePrepare } from "../../codecs/main/prepare-request.ts";
import { decode as decodeStatus } from "../../codecs/main/status-request.ts";
import type {
	AgentsProvider,
	ContextSelection,
	NotStarted,
	NotValid,
	Session,
	WorkdirFailed,
} from "../../domain/index.ts";
import {
	DispatchBody,
	PrepareBody,
	type SpawnSpec,
	StatusBody,
} from "../../generated/client/review-tool.g.ts";
import {
	type Arguments,
	jsonRequest,
	namedRequest,
} from "../common/parsing.ts";

interface AgentsLocator {
	readonly providerFor: (spawn: SpawnSpec) => AgentsProvider;
}

interface DispatchController {
	readonly dispatch: (
		session: Session,
		selection: ContextSelection,
		agentsProvider: AgentsProvider,
	) => Effect.Effect<Session, NotValid | NotStarted>;
}

class DispatchCommand {
	private readonly targetSession: Session;
	private readonly selection: ContextSelection;
	private readonly spawnSpec: SpawnSpec;

	private constructor(
		targetSession: Session,
		selection: ContextSelection,
		spawnSpec: SpawnSpec,
	) {
		this.targetSession = targetSession;
		this.selection = selection;
		this.spawnSpec = spawnSpec;
		Object.freeze(this);
	}

	static from(
		commandArguments: Arguments,
	): Effect.Effect<DispatchCommand, NotValid> {
		return jsonRequest(DispatchBody, decodeDispatch, commandArguments).pipe(
			Effect.map((decoded) => {
				const [targetSession, selection, spawnSpec] = decoded;
				return new DispatchCommand(targetSession, selection, spawnSpec);
			}),
		);
	}

	dispatchOn(
		controller: DispatchController,
		agents: AgentsLocator,
	): Effect.Effect<Session, NotValid | NotStarted> {
		return controller.dispatch(
			this.targetSession,
			this.selection,
			agents.providerFor(this.spawnSpec),
		);
	}
}

const prepareCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<Session, NotValid | WorkdirFailed> =>
	jsonRequest(PrepareBody, decodePrepare, commandArguments);

const dispatchCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<DispatchCommand, NotValid> =>
	DispatchCommand.from(commandArguments);

const statusCommandOf = (
	commandArguments: Arguments,
): Effect.Effect<Session, NotValid> =>
	namedRequest(StatusBody, decodeStatus, commandArguments);

export type { AgentsLocator };
export {
	DispatchCommand,
	dispatchCommandOf,
	prepareCommandOf,
	statusCommandOf,
};
