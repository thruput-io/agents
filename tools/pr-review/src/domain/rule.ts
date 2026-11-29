import type { Rule as RuleShape } from "../generated/domain/rule.g.ts";

class Rule {
	declare private readonly id: RuleShape["id"];

	private constructor(shape: RuleShape) {
		this.id = shape.id;
		Object.freeze(this);
	}

	isSameAs(other: Rule): boolean {
		return this.id === other.id;
	}
}

export { Rule };
