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

export { Outcome };
