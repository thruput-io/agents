import assert from "node:assert/strict";
import { test as it } from "node:test";
import { RuleId } from "./rule-id.ts";

const toLink = (id: RuleId): string =>
	id.format((label, slug) => `[${label}](https://thruput.se/agents/#${slug})`);

it("RuleId.format renders the unslugged label and apostrophe-stripped slug", () => {
	const formatted = [
		RuleId.of("No silent catch"),
		RuleId.of("Tell, don't ask"),
		RuleId.of("Integration Tests Are Black-Box"),
	].map(toLink);

	assert.deepEqual(formatted, [
		"[No silent catch](https://thruput.se/agents/#no-silent-catch)",
		"[Tell, don't ask](https://thruput.se/agents/#tell-dont-ask)",
		"[Integration Tests Are Black-Box](https://thruput.se/agents/#integration-tests-are-black-box)",
	]);
});
