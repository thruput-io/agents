import type { Effect } from "effect";
import type { ProbeId, Rule, Rules } from "../generated/domain/domain.g.ts";
import { AllRules } from "./all-rules.ts";
import type { NotDefined } from "./errors.ts";
import type { ProbeCatalog } from "./probes.ts";
import type { GovernanceEntry, Term } from "./term.ts";

class Governance {
	private readonly allRules: Rules;
	private readonly probeCatalog: ProbeCatalog;
	private readonly entries: readonly GovernanceEntry[];

	private constructor(
		allRules: Rules,
		probeCatalog: ProbeCatalog,
		entries: readonly GovernanceEntry[],
	) {
		this.allRules = allRules;
		this.probeCatalog = probeCatalog;
		this.entries = Object.freeze([...entries]);
		Object.freeze(this);
	}

	static of(
		allRules: Rules,
		probeCatalog: ProbeCatalog,
		entries: readonly GovernanceEntry[],
	): Governance {
		AllRules.use(allRules);
		return new Governance(allRules, probeCatalog, entries);
	}

	rulesFor(probe: ProbeId): readonly Rule[] {
		return this.allRules.rules.filter((rule: Rule) => rule.group === probe);
	}

	probes(): ProbeCatalog {
		return this.probeCatalog;
	}

	define(term: Term): Effect.Effect<GovernanceEntry, NotDefined> {
		return term.definitionIn(this.entries);
	}
}

export { Governance };
