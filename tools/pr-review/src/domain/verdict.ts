import type { RuleId } from "./rule-id.ts";
import type { ValidAnchor } from "./surface.ts";

interface Description {}

interface Verdict {
	isFor(ruleId: RuleId): boolean;
}

interface Violation extends Verdict {}
interface Clean extends Verdict {}
interface NotApplicable extends Verdict {}

class ViolationImpl implements Violation {
	private readonly ruleId: RuleId;
	private readonly anchor: ValidAnchor;
	private readonly description: Description;

	constructor(
		ruleId: RuleId,
		anchor: ValidAnchor,
		description: Description,
	) {
		this.ruleId = ruleId;
		this.anchor = anchor;
		this.description = description;
		Object.freeze(this);
	}

	isFor(other: RuleId): boolean {
		return this.ruleId.sameAs(other);
	}
}

const Violation = {
	of(
		ruleId: RuleId,
		anchor: ValidAnchor,
		description: Description,
	): Violation {
		return new ViolationImpl(ruleId, anchor, description);
	},
};

const Clean = {
	of(ruleId: RuleId): Clean {
		return Object.freeze({
			isFor: (other: RuleId): boolean => ruleId.sameAs(other),
		});
	},
};

const NotApplicable = {
	of(ruleId: RuleId): NotApplicable {
		return Object.freeze({
			isFor: (other: RuleId): boolean => ruleId.sameAs(other),
		});
	},
};

export type { Description, Verdict };
export { Clean, NotApplicable, Violation };
