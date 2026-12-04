import { Effect } from "effect";
import type { Agent, Host } from "../../domain/index.ts";

type Stopping<Port> = {
	readonly [Operation in keyof Port]: () => Effect.Effect<never>;
};

type Unimplemented = `Host.${keyof Host}` | `Agent.${keyof Agent}`;

const stopped = (operation: Unimplemented): Effect.Effect<never> =>
	Effect.die(new Error(`not yet implemented: ${operation}`));

const notYetImplementedHost: Stopping<Host> = {
	canHandle: (): Effect.Effect<never> => stopped("Host.canHandle"),
	getChange: (): Effect.Effect<never> => stopped("Host.getChange"),
	postReport: (): Effect.Effect<never> => stopped("Host.postReport"),
};

const notYetImplementedAgent: Stopping<Agent> = {
	spawn: (): Effect.Effect<never> => stopped("Agent.spawn"),
	terminate: (): Effect.Effect<never> => stopped("Agent.terminate"),
};

export { notYetImplementedAgent, notYetImplementedHost };
