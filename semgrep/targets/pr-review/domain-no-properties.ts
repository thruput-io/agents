import type { Effect } from "effect";
import type { Rule } from "../../tools/pr-review/src/domain/rule.ts";

// ruleid: domain-no-properties
interface BadDomainInterface {
	readonly rule: Rule;
}

// ruleid: domain-no-properties
interface BadMixedInterface {
	readonly run: (rule: Rule) => Effect.Effect<Rule>;
	readonly rule: Rule;
}

// ruleid: domain-no-properties
interface BadMutableInterface {
	rule: Rule;
}

// ruleid: domain-no-properties
interface BadOptionalInterface {
	readonly rule?: Rule;
}

interface GoodDomainInterface {
	// ok: domain-no-properties
	selectFrom(rules: readonly Rule[]): readonly Rule[];
	// ok: domain-no-properties
	run: (rule: Rule) => Effect.Effect<Rule>;
	// ok: domain-no-properties
	readonly ping: () => Effect.Effect<Rule>;
}

class HiddenImpl {
	private constructor() {}
}

// ok: domain-exports-interfaces-only
export type {
	BadDomainInterface,
	BadMixedInterface,
	BadMutableInterface,
	BadOptionalInterface,
	GoodDomainInterface,
};
// ruleid: domain-exports-interfaces-only
export { HiddenImpl };
