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
	private readonly heldGlossary: readonly Defined[];

	private constructor([probe, instructions, rules, glossary]: readonly [
		Probe,
		Instructions,
		readonly Rule[],
		readonly Defined[],
	]) {
		this.heldProbe = probe;
		this.heldInstructions = instructions;
		this.heldRules = rules;
		this.heldGlossary = glossary;
		Object.freeze(this);
	}

	static of(
		probe: Probe,
		instructions: Instructions,
		rules: readonly Rule[],
	): Task {
		return new Task([probe, instructions, rules, []]);
	}

	withGlossary(glossary: readonly Defined[]): Task {
		return new Task([
			this.heldProbe,
			this.heldInstructions,
			this.heldRules,
			glossary,
		]);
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
