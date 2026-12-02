import type { Effect } from "effect";
import type { TargetUrl } from "../domain/target-url.ts";
import type { HostError } from "./host-error.ts";
import type { Verdict } from "./verdict.ts";

class Outcome {
	private readonly heldVerdicts: readonly Verdict[];

	private constructor(verdicts: readonly Verdict[]) {
		this.heldVerdicts = verdicts;
		Object.freeze(this);
	}

	static of(verdicts: readonly Verdict[]): Outcome {
		return new Outcome(verdicts);
	}

	verdicts(): readonly Verdict[] {
		return this.heldVerdicts;
	}
}

interface Poster {
	postReport: (
		url: TargetUrl,
		outcome: Outcome,
	) => Effect.Effect<Outcome, HostError>;
}

export type { Poster };
export { Outcome };
