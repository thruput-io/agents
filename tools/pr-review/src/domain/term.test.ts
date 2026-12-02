import assert from "node:assert/strict";
import { test as it } from "node:test";
import { termSample } from "./sample.test-support.ts";
import type { Term } from "./term.ts";

const headCommit: Term = termSample("head-commit");

it("a term selects the item paired with a term of the same slug", () => {
	assert.deepEqual(
		termSample("head-commit").selectFrom([[headCommit, headCommit]]),
		[headCommit],
	);
});

it("a term selects nothing from a pair with another slug", () => {
	assert.deepEqual(
		termSample("base-commit").selectFrom([[headCommit, headCommit]]),
		[],
	);
});
