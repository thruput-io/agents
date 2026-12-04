import type { Rule } from "./rule.ts";
import type { Task } from "./task.ts";
import type { Verdict } from "./verdict.ts";

class Ledger {
	private readonly task: Task;
	private readonly heldVerdicts: readonly Verdict[];

	private constructor(task: Task, verdicts: readonly Verdict[]) {
		this.task = task;
		this.heldVerdicts = verdicts;
		Object.freeze(this);
	}

	static of(task: Task, verdicts: readonly Verdict[]): Ledger {
		return new Ledger(task, verdicts);
	}

	remaining(): readonly Rule[] {
		return this.task.unjudged(this.heldVerdicts);
	}

	verdicts(): readonly Verdict[] {
		return this.heldVerdicts;
	}
}

export { Ledger };
