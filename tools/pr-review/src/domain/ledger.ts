import { Effect } from "effect";
import type { Group, Rule } from "../generated/domain/domain.g.ts";
import { AllRules } from "./all-rules.ts";
import { NotAssigned, type NotValid } from "./errors.ts";
import { RuleId } from "./rule-id.ts";
import type { Surface } from "./surface.ts";
import type { Verdict } from "./verdict.ts";

interface Ledger {
	readonly probe: () => Group;
	readonly report: (verdict: Verdict) => Effect.Effect<Ledger, NotAssigned>;
	readonly unjudged: () => readonly Rule[];
	readonly verdicts: () => readonly Verdict[];
}

type ReportRequest = (
	ledger: Ledger,
	surface: Surface,
) => Effect.Effect<Ledger, NotValid | NotAssigned>;

class LedgerImpl implements Ledger {
	private readonly group: Group;
	private readonly verdictsList: readonly Verdict[];

	private constructor(group: Group, verdicts: readonly Verdict[]) {
		this.group = group;
		this.verdictsList = Object.freeze([...verdicts]);
		Object.freeze(this);
	}

	static of(group: Group): LedgerImpl {
		return new LedgerImpl(group, []);
	}

	static from(group: Group, verdicts: readonly Verdict[]): LedgerImpl {
		return new LedgerImpl(group, verdicts);
	}

	probe(): Group {
		return this.group;
	}

	unjudged(): readonly Rule[] {
		return AllRules.forGroup(this.group).filter(
			(rule) =>
				!this.verdictsList.some((verdict) => verdict.isFor(RuleId.of(rule.id))),
		);
	}

	verdicts(): readonly Verdict[] {
		return this.verdictsList;
	}

	report(verdict: Verdict): Effect.Effect<Ledger, NotAssigned> {
		const isAssigned = AllRules.forGroup(this.group).some((rule) =>
			verdict.isFor(RuleId.of(rule.id)),
		);
		const isReported = this.verdictsList.some((existing) =>
			existing.sameRuleAs(verdict),
		);
		if (!isAssigned || isReported) {
			return Effect.fail(NotAssigned);
		}
		return Effect.succeed(
			new LedgerImpl(this.group, this.verdictsList.concat(verdict)),
		);
	}
}

export type { Ledger, ReportRequest };
export { LedgerImpl };
