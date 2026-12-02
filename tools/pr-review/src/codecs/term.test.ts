import assert from "node:assert/strict";
import { test as it } from "node:test";
import { TermCodec } from "./term.ts";

it("a term is read as its lowercase hyphenated slug, with or without brackets", () => {
	assert.deepEqual(
		[
			TermCodec.encode(TermCodec.decode("[[Pull request]]")),
			TermCodec.encode(TermCodec.decode("Tell, don't ask")),
			TermCodec.encode(TermCodec.decode("  Domain-only interfaces  ")),
		],
		["pull-request", "tell-don-t-ask", "domain-only-interfaces"],
	);
});

it("a term with no letters or digits is not decoded", () => {
	assert.deepEqual(
		[
			TermCodec.safeDecode("").success,
			TermCodec.safeDecode("   ").success,
			TermCodec.safeDecode("[[]]").success,
			TermCodec.safeDecode("---").success,
		],
		[false, false, false, false],
	);
});
