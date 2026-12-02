import type { Rule as RuleShape } from "../generated/domain/rule.g.ts";

class Rule {
	private readonly id: RuleShape["id"];

	private constructor(shape: RuleShape) {
		this.id = shape.id;
		Object.freeze(this);
	}

	static of(shape: RuleShape): Rule {
		return new Rule(shape);
	}

	static shapeOf(rule: Rule): RuleShape {
		return { id: rule.id };
	}

	selectFrom(rules: readonly Rule[]): readonly Rule[] {
		return rules.filter((rule) => rule.id === this.id);
	}

	excludeFrom(rules: readonly Rule[]): readonly Rule[] {
		return rules.filter((rule) => rule.id !== this.id);
	}
}

export { Rule };
