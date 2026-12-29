import { Effect } from "effect";

const stopping = (): never => {
	// ruleid: answer-failure-as-value
	throw new Error("stopped");
};

const dying = (eff: Effect.Effect<string, Error>): Effect.Effect<string> =>
	// ruleid: answer-failure-as-value
	eff.pipe(Effect.orDie);

// ok: answer-failure-as-value
const answering = (): Error => new Error("answered");

export { answering, dying, stopping };
