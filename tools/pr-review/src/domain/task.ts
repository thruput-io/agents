import type { Group } from "../generated/domain/rules.g.ts";
import type { Instructions } from "./instructions.ts";
import type { Probe } from "./probe.ts";
import type { Rule } from "./rule.ts";
import type { Rulebook } from "./rulebook.ts";
import type { Verdict } from "./verdict.ts";

class Task {
	private readonly heldProbe: Probe;
	private readonly heldInstructions: Instructions;
	private readonly rulebook: Rulebook;
	private readonly heldGroup: Group;

	private constructor([probe, instructions, rulebook, group]: readonly [
		Probe,
		Instructions,
		Rulebook,
		Group,
	]) {
		this.heldProbe = probe;
		this.heldInstructions = instructions;
		this.rulebook = rulebook;
		this.heldGroup = group;
		Object.freeze(this);
	}

	static of(parts: readonly [Probe, Instructions, Rulebook, Group]): Task {
		return new Task(parts);
	}

	probe(): Probe {
		return this.heldProbe;
	}

	instructions(): Instructions {
		return this.heldInstructions;
	}

	rules(): readonly Rule[] {
		return this.rulebook.inGroup(this.heldGroup);
	}

	unjudged(verdicts: readonly Verdict[]): readonly Rule[] {
		return this.rulebook.unjudgedInGroup(this.heldGroup, verdicts);
	}
}

type Probes = readonly Task[];

export type { Probes };
export { Task };
