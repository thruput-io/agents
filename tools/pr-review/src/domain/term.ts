import slugify from "@sindresorhus/slugify";
import { Effect } from "effect";
import type { Definitions } from "../generated/domain/definitions.g.ts";
import type {
	Principles,
	Rationales,
	Rules,
} from "../generated/domain/domain.g.ts";
import { NotDefined } from "./errors.ts";

type GovernanceEntry =
	| Rules["rules"][number]
	| Principles["principles"][number]
	| Rationales["rationales"][number]
	| Definitions["definitions"][number];

class Term {
	private readonly key: symbol;

	private constructor(key: symbol) {
		this.key = key;
		Object.freeze(this);
	}

	static of(key: symbol): Term {
		return new Term(key);
	}

	selectFrom<Held>(entries: readonly (readonly [Term, Held])[]): Held[] {
		return entries
			.filter(([term]: readonly [Term, Held]) => term.key === this.key)
			.map(([, held]: readonly [Term, Held]): Held => held);
	}

	definitionIn([rules, principles, rationales, definitions]: readonly [
		Rules,
		Principles,
		Rationales,
		Definitions,
	]): Effect.Effect<GovernanceEntry, NotDefined> {
		const entries: readonly (readonly [symbol, GovernanceEntry])[] = [
			...rules.rules.map((r): readonly [symbol, GovernanceEntry] => [
				Symbol.for(slugify(r.id)),
				r,
			]),
			...principles.principles.map((p): readonly [symbol, GovernanceEntry] => [
				Symbol.for(slugify(p.id)),
				p,
			]),
			...rationales.rationales.map((r): readonly [symbol, GovernanceEntry] => [
				Symbol.for(slugify(r.id)),
				r,
			]),
			...definitions.definitions.map(
				(d): readonly [symbol, GovernanceEntry] => [
					Symbol.for(slugify(d.id)),
					d,
				],
			),
		];
		const found = entries.find(([slug]) => slug === this.key);
		if (found === undefined) {
			return Effect.fail(NotDefined);
		}
		return Effect.succeed(found[1]);
	}
}

export type { GovernanceEntry };
export { Term };
