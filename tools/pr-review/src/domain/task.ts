import type { Definition } from "../domain/definition.ts";
import type { Probe } from "../domain/probe.ts";
import type { Rule } from "../domain/rule.ts";
import type { Instructions } from "./instructions.ts";
import type { Term } from "./term.ts";

type Defined = readonly [Term, Definition];

class Task {
	private readonly heldProbe: Probe;
	private readonly heldInstructions: Instructions;
	private readonly heldRules: readonly Rule[];
	private readonly heldGlossary: readonly Defined[] = [];

	private constructor(
		probe: Probe,
		instructions: Instructions,
		rules: readonly Rule[],
	) {
		this.heldProbe = probe;
		this.heldInstructions = instructions;
		this.heldRules = rules;
	}

	static of(
		probe: Probe,
		instructions: Instructions,
		rules: readonly Rule[],
	): Task {
		const created = new Task(probe, instructions, rules);
		Object.freeze(created);
		return created;
	}

	withGlossary(glossary: readonly Defined[]): Task {
		const copy = new Task(
			this.heldProbe,
			this.heldInstructions,
			this.heldRules,
		);
		Object.defineProperty(copy, "heldGlossary", { value: glossary });
		Object.freeze(copy);
		return copy;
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

	glossary(): readonly Defined[] {
		return this.heldGlossary;
	}
}

type Probes = readonly Task[];

export type { Defined, Probes };
export { Task };
