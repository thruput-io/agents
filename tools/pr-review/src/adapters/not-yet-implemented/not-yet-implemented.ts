import { Effect } from "effect";
import type { Agent } from "../../domain/index.ts";

type Stopping<Port> = {
	readonly [Operation in keyof Port]: () => Effect.Effect<never>;
};

type Unimplemented = `Agent.${keyof Agent}`;

const stopped = (operation: Unimplemented): Effect.Effect<never> =>
	Effect.die(new Error(`not yet implemented: ${operation}`));

const notYetImplementedAgent: Stopping<Agent> = {
	spawn: (): Effect.Effect<never> => stopped("Agent.spawn"),
	terminate: (): Effect.Effect<never> => stopped("Agent.terminate"),
};

export { notYetImplementedAgent };
