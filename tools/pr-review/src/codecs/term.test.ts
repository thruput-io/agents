import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Term } from "../domain/term.ts";
import { decodeTerm } from "./term.ts";

it("a term is read as its lowercase hyphenated slug, with or without brackets", () => {
	assert.deepEqual(
		[
			decodeTerm("[[No optionality]]"),
			decodeTerm("No optionality"),
			decodeTerm("  [[Make illegal states unrepresentable]]  "),
		],
		[
			Term.of({ slug: "no-optionality" }),
			Term.of({ slug: "no-optionality" }),
			Term.of({ slug: "make-illegal-states-unrepresentable" }),
		],
	);
});

it("a term with no letters or digits is not decoded", () => {
	assert.throws(() => decodeTerm(""));
	assert.throws(() => decodeTerm("   "));
	assert.throws(() => decodeTerm("[[]]"));
	assert.throws(() => decodeTerm("---"));
});
