import type { RuleId } from "./rule-id.ts";
import type { ValidAnchor } from "./surface.ts";

interface Description {
	readonly format: <Result>(render: (text: string) => Result) => Result;
}

const Description = {
	of(text: string): Description {
		return Object.freeze({
			format: <Result>(render: (raw: string) => Result): Result => render(text),
		});
	},
};

interface VerdictTarget {
	readonly clean: (ruleId: RuleId) => void;
	readonly notApplicable: (ruleId: RuleId) => void;
	readonly violation: (
		ruleId: RuleId,
		anchor: ValidAnchor,
		description: Description,
	) => void;
}

interface Verdict {
	readonly isFor: (ruleId: RuleId) => boolean;
	readonly sameRuleAs: (other: Verdict) => boolean;
	readonly deliverTo: (target: VerdictTarget) => void;
}

class VerdictImpl implements Verdict {
	private readonly ruleId: RuleId;
	private readonly onDeliver: (target: VerdictTarget, ruleId: RuleId) => void;

	constructor(
		ruleId: RuleId,
		onDeliver: (target: VerdictTarget, ruleId: RuleId) => void,
	) {
		this.ruleId = ruleId;
		this.onDeliver = onDeliver;
		Object.freeze(this);
	}

	isFor(other: RuleId): boolean {
		return this.ruleId.sameAs(other);
	}

	sameRuleAs(other: Verdict): boolean {
		return other.isFor(this.ruleId);
	}

	deliverTo(target: VerdictTarget): void {
		this.onDeliver(target, this.ruleId);
	}
}

const Clean = {
	of: (ruleId: RuleId): Verdict =>
		new VerdictImpl(ruleId, (target, id) => target.clean(id)),
};

const NotApplicable = {
	of: (ruleId: RuleId): Verdict =>
		new VerdictImpl(ruleId, (target, id) => target.notApplicable(id)),
};

const Violation = {
	of: (
		ruleId: RuleId,
		anchor: ValidAnchor,
		description: Description,
	): Verdict =>
		new VerdictImpl(ruleId, (target, id) =>
			target.violation(id, anchor, description),
		),
};

export type { Verdict, VerdictTarget };
export { Clean, Description, NotApplicable, Violation };
