import type { Rule } from "./rule.ts";
import type { Verdict } from "./verdict.ts";

class Ledger {
	private readonly heldRemaining: readonly Rule[];
	private readonly heldVerdicts: readonly Verdict[];

	private constructor(
		remaining: readonly Rule[],
		verdicts: readonly Verdict[],
	) {
		this.heldRemaining = remaining;
		this.heldVerdicts = verdicts;
		Object.freeze(this);
	}

	static of(remaining: readonly Rule[], verdicts: readonly Verdict[]): Ledger {
		return new Ledger(remaining, verdicts);
	}

	remaining(): readonly Rule[] {
		return this.heldRemaining;
	}

	verdicts(): readonly Verdict[] {
		return this.heldVerdicts;
	}
}

export { Ledger };
