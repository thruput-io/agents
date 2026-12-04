import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid } from "../domain/not-valid.ts";
import { Term } from "../domain/term.ts";
import { decodeTermSlug } from "./sub/define-request.ts";

it("a term is read as its lowercase hyphenated slug, with or without brackets", () => {
	assert.deepEqual(
		[
			Effect.runSync(decodeTermSlug("[[No optionality]]")),
			Effect.runSync(decodeTermSlug("No optionality")),
			Effect.runSync(
				decodeTermSlug("  [[Make illegal states unrepresentable]]  "),
			),
		],
		[
			Term.of(Symbol.for("no-optionality")),
			Term.of(Symbol.for("no-optionality")),
			Term.of(Symbol.for("make-illegal-states-unrepresentable")),
		],
	);
});

it("a term with no letters or digits is not decoded", () => {
	assert.deepEqual(
		["", "   ", "[[]]", "---"].map(
			(raw: string): boolean =>
				Effect.runSync(Effect.flip(decodeTermSlug(raw))) instanceof NotValid,
		),
		[true, true, true, true],
	);
});
