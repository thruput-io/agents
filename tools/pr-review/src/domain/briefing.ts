import { Effect } from "effect";
import type { Definition } from "./definition.ts";
import type { Instructions } from "./instructions.ts";
import type { NoPage } from "./no-page.ts";
import type { NotAcknowledged } from "./not-acknowledged.ts";
import { NotDefined } from "./not-defined.ts";
import type { Page } from "./page.ts";
import type { Rule } from "./rule.ts";
import type { Defined } from "./task.ts";
import type { Term } from "./term.ts";

class Briefing {
	private readonly heldInstructions: Instructions;
	private readonly heldRules: Effect.Effect<readonly Rule[], NotAcknowledged>;
	private readonly heldPage: Effect.Effect<Page, NotAcknowledged | NoPage>;
	private readonly glossary: readonly Defined[];

	private constructor([instructions, rules, page, glossary]: readonly [
		Instructions,
		Effect.Effect<readonly Rule[], NotAcknowledged>,
		Effect.Effect<Page, NotAcknowledged | NoPage>,
		readonly Defined[],
	]) {
		this.heldInstructions = instructions;
		this.heldRules = rules;
		this.heldPage = page;
		this.glossary = glossary;
		Object.freeze(this);
	}

	static of(
		instructions: Instructions,
		rules: Effect.Effect<readonly Rule[], NotAcknowledged>,
		page: Effect.Effect<Page, NotAcknowledged | NoPage>,
	): Briefing {
		return new Briefing([instructions, rules, page, []]);
	}

	withGlossary(glossary: readonly Defined[]): Briefing {
		return new Briefing([
			this.heldInstructions,
			this.heldRules,
			this.heldPage,
			glossary,
		]);
	}

	instructions(): Instructions {
		return this.heldInstructions;
	}

	rules(): Effect.Effect<readonly Rule[], NotAcknowledged> {
		return this.heldRules;
	}

	page(): Effect.Effect<Page, NotAcknowledged | NoPage> {
		return this.heldPage;
	}

	definitionOf(term: Term): Effect.Effect<Definition, NotDefined> {
		return Effect.fromNullishOr(term.selectFrom(this.glossary)[0]).pipe(
			Effect.mapError((): NotDefined => NotDefined.create()),
		);
	}
}

export { Briefing };
