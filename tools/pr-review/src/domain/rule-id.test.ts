import assert from "node:assert/strict";
import { test as it } from "node:test";
import { RuleId } from "./rule-id.ts";

it("RuleId compares equality and passes its label to a renderer", () => {
	const id = RuleId.of("Tell, don't ask");

	assert.deepEqual(
		[
			id.sameAs(RuleId.of("Tell, don't ask")),
			id.sameAs(RuleId.of("No silent catch")),
			id.format((label) => label),
		],
		[true, false, "Tell, don't ask"],
	);
});
