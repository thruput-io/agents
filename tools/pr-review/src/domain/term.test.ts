import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotDefined, NotValid } from "./errors.ts";
import { type GovernanceEntry, Term } from "./term.ts";

it("Term.from normalizes text into a slug and rejects empty or punctuation-only input", () => {
	const bracketed = Effect.runSync(Term.from("[[Head Commit]]"));
	const plain = Effect.runSync(Term.from("head-commit"));
	const rejected = ["", "   ", "[[]]", "---"].map((raw) =>
		Effect.runSync(Effect.flip(Term.from(raw))),
	);

	assert.deepEqual(
		[bracketed, rejected],
		[plain, [NotValid, NotValid, NotValid, NotValid]],
	);
});

it("Term.definitionIn resolves matching governance entries and fails with NotDefined when missing", () => {
	const entry: GovernanceEntry = {
		id: "Head commit",
		specification: "The reviewed commit.",
	};
	const axiom: GovernanceEntry = {
		id: "Shift Left",
		parent: "Speed Through Discipline",
		body: "Do it early.",
	};
	const corpus: readonly GovernanceEntry[] = [entry, axiom];
	const foundDef = Effect.runSync(
		Effect.runSync(Term.from("head-commit")).definitionIn(corpus),
	);
	const foundAxiom = Effect.runSync(
		Effect.runSync(Term.from("Shift Left")).definitionIn(corpus),
	);
	const missing = Effect.runSync(
		Effect.flip(Effect.runSync(Term.from("base-commit")).definitionIn(corpus)),
	);

	assert.deepEqual([foundDef, foundAxiom, missing], [entry, axiom, NotDefined]);
});
