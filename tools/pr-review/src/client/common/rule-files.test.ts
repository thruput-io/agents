import assert from "node:assert/strict";
import { test as it } from "node:test";
import { rulebookOf } from "./rule-files.ts";

const texts: Parameters<typeof rulebookOf>[0] = {
	rules:
		"rules:\n- id: Stated purpose\n  marker: MUST\n  group: Purpose\n  parent: Do One Thing\n  body: State the [[Purpose]].\n",
	principles:
		"principles:\n- id: Do One Thing\n  parent: One owner\n  body: One thing.\n",
	definitions:
		"definitions:\n- id: Ledger\n  specification: What is recorded.\n",
	probes:
		"acknowledgementRequest: Send the sentence\nkinds:\n  rules:\n    task: Probe it\nprobes:\n  - name: purpose\n    group: Purpose\n    kind: rules\n",
};

it("the rule files and the probes file are read into one rule data with how the commands are called", () => {
	assert.deepEqual(rulebookOf(texts, ["a command"]), {
		rules: [
			{
				id: "Stated purpose",
				marker: "MUST",
				group: "Purpose",
				parent: "Do One Thing",
				body: "State the [[Purpose]].",
			},
		],
		principles: [
			{ id: "Do One Thing", parent: "One owner", body: "One thing." },
		],
		definitions: [{ id: "Ledger", specification: "What is recorded." }],
		assigned: {
			acknowledgementRequest: "Send the sentence",
			kinds: { rules: { task: "Probe it" } },
			probes: [{ name: "purpose", group: "Purpose", kind: "rules" }],
		},
		usage: ["a command"],
	});
});

it("a probes file with a probe name that is not lower case words is refused", () => {
	assert.throws((): object =>
		rulebookOf(
			{ ...texts, probes: texts.probes.replace("purpose", "Purpose 1") },
			[],
		),
	);
});
