import type { Effect } from "effect";
import type { Rule } from "../tools/pr-review/src/domain/rule.ts";

interface BadDomainInterface {
	// ruleid: domain-no-properties
	readonly rule: Rule;
}

interface GoodDomainInterface {
	// ok: domain-no-properties
	selectFrom(rules: readonly Rule[]): readonly Rule[];
	// ok: domain-no-properties
	run: (rule: Rule) => Effect.Effect<Rule>;
}

export type { BadDomainInterface, GoodDomainInterface };
