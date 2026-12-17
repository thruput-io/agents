import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid } from "../domain/errors.ts";
import { Term } from "../domain/term.ts";
import { decode } from "./sub/define-request.ts";

const probe = Buffer.from("purpose\n/work/s__%2Frepo%40a..b").toString(
	"base64url",
);
const decodeTerm = (term: string): Effect.Effect<Term, NotValid> =>
	decode(Effect.succeed({ probe, term })).pipe(
		Effect.map(([, decoded]) => decoded),
	);

it("a term is read as its lowercase hyphenated slug, with or without brackets", () => {
	assert.deepEqual(
		[
			Effect.runSync(decodeTerm("[[No optionality]]")),
			Effect.runSync(decodeTerm("No optionality")),
			Effect.runSync(decodeTerm("  [[Make illegal states unrepresentable]]  ")),
		],
		[
			Effect.runSync(Term.from("no-optionality")),
			Effect.runSync(Term.from("no-optionality")),
			Effect.runSync(Term.from("make-illegal-states-unrepresentable")),
		],
	);
});

it("a term with no letters or digits is not decoded", () => {
	assert.deepEqual(
		["", "   ", "[[]]", "---"].map(
			(raw: string): boolean =>
				Effect.runSync(Effect.flip(decodeTerm(raw))) === NotValid,
		),
		[true, true, true, true],
	);
});
