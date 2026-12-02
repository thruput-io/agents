import type { Rule as RuleShape } from "../tools/pr-review/src/generated/domain/rule.g.ts";

class Sample {
	// ok: no-string-literals-in-domain
	private readonly id: RuleShape["id"];

	private constructor(shape: RuleShape) {
		this.id = shape.id;
	}

	static of(shape: RuleShape): Sample {
		return new Sample(shape);
	}

	label(): string {
		// ruleid: no-string-literals-in-domain
		return "literal";
	}

	template(): string {
		// ruleid: no-string-literals-in-domain
		return `value:${this.id}`;
	}
}

export { Sample };
