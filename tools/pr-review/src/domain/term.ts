import slugify from "@sindresorhus/slugify";
import { Effect } from "effect";
import type { Definitions } from "../generated/domain/definitions.g.ts";
import type {
	Principles,
	Rationales,
	Rules,
} from "../generated/domain/domain.g.ts";
import { NotDefined } from "./errors.ts";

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
	]): Effect.Effect<string, NotDefined> {
		const entries: readonly (readonly [symbol, string])[] = [
			...rules.rules.map((r): readonly [symbol, string] => [
				Symbol.for(slugify(r.id)),
				`Parent: ${r.parent}\n\n${r.body}`,
			]),
			...principles.principles.map((p): readonly [symbol, string] => [
				Symbol.for(slugify(p.id)),
				`Parent: ${p.parent}\n\n${p.body}`,
			]),
			...rationales.rationales.map((r): readonly [symbol, string] => [
				Symbol.for(slugify(r.id)),
				`Parent: ${r.parent}\n\n${r.body}`,
			]),
			...definitions.definitions.map((d): readonly [symbol, string] => [
				Symbol.for(slugify(d.id)),
				d.specification,
			]),
		];
		const found = entries.find(([slug]) => slug === this.key);
		if (found === undefined) {
			return Effect.fail(NotDefined);
		}
		return Effect.succeed(found[1]);
	}
}

export { Term };
