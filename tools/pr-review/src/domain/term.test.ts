import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Term } from "./term.ts";

const headCommit: Term = Term.of(Symbol.for("head-commit"));

it("a term selects the item paired with a term of the same slug", () => {
	assert.deepEqual(
		Term.of(Symbol.for("head-commit")).selectFrom([[headCommit, headCommit]]),
		[headCommit],
	);
});

it("a term selects nothing from a pair with another slug", () => {
	assert.deepEqual(
		Term.of(Symbol.for("base-commit")).selectFrom([[headCommit, headCommit]]),
		[],
	);
});
