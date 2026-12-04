import type { Instructions } from "./instructions.ts";
import type { Probe } from "./probe.ts";
import type { Rule } from "./rule.ts";

class Task {
	private readonly heldProbe: Probe;
	private readonly heldInstructions: Instructions;
	private readonly heldRules: readonly Rule[];

	private constructor(
		probe: Probe,
		instructions: Instructions,
		rules: readonly Rule[],
	) {
		this.heldProbe = probe;
		this.heldInstructions = instructions;
		this.heldRules = rules;
		Object.freeze(this);
	}

	static of(
		probe: Probe,
		instructions: Instructions,
		rules: readonly Rule[],
	): Task {
		return new Task(probe, instructions, rules);
	}

	probe(): Probe {
		return this.heldProbe;
	}

	instructions(): Instructions {
		return this.heldInstructions;
	}

	rules(): readonly Rule[] {
		return this.heldRules;
	}
}

type Probes = readonly Task[];

export type { Probes };
export { Task };
