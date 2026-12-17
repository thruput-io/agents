import type { Rule as RuleShape } from "../tools/pr-review/src/generated/domain/rule.g.ts";

class Sample {
	// ok: no-string-literals-in-domain
	private readonly shape: RuleShape;

	private constructor(shape: RuleShape) {
		this.shape = shape;
	}

	static of(shape: RuleShape): Sample {
		return new Sample(shape);
	}

	id(): RuleShape {
		return this.shape;
	}

	label(): string {
		// ruleid: no-string-literals-in-domain
		return "literal";
	}

	template(): string {
		// ruleid: no-string-literals-in-domain
		return `value:${this.shape.id}`;
	}
}

export { Sample };
