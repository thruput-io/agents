import { Effect } from "effect";
import type { Group } from "../generated/domain/domain.g.ts";
import { AllRules } from "./all-rules.ts";
import { NotAssigned } from "./errors.ts";
import type { RuleId } from "./rule-id.ts";
import type { ValidAnchor } from "./surface.ts";
import {
	Clean,
	type Description,
	NotApplicable,
	type Verdict,
	Violation,
} from "./verdict.ts";

interface Reporter {
	clean(): Ledger;
	notApplicable(): Ledger;
	violation(anchor: ValidAnchor, description: Description): Ledger;
}

interface Ledger {
	report(ruleId: RuleId): Effect.Effect<Reporter, NotAssigned>;
}

class LedgerImpl implements Ledger {
	private readonly group: Group;
	private readonly verdicts: readonly Verdict[];

	private constructor(group: Group, verdicts: readonly Verdict[]) {
		this.group = group;
		this.verdicts = Object.freeze([...verdicts]);
		Object.freeze(this);
	}

	static of(group: Group): LedgerImpl {
		return new LedgerImpl(group, []);
	}

	report(ruleId: RuleId): Effect.Effect<Reporter, NotAssigned> {
		const isAssigned = AllRules.isAssigned(this.group, ruleId);
		const isReported = this.verdicts.some((verdict) => verdict.isFor(ruleId));
		if (!isAssigned || isReported) {
			return Effect.fail(NotAssigned);
		}
		return Effect.succeed<Reporter>({
			clean: (): Ledger =>
				new LedgerImpl(this.group, this.verdicts.concat(Clean.of(ruleId))),
			notApplicable: (): Ledger =>
				new LedgerImpl(
					this.group,
					this.verdicts.concat(NotApplicable.of(ruleId)),
				),
			violation: (anchor: ValidAnchor, description: Description): Ledger =>
				new LedgerImpl(
					this.group,
					this.verdicts.concat(Violation.of(ruleId, anchor, description)),
				),
		});
	}
}

export type { Ledger, Reporter };
export { LedgerImpl };
