import type { Rulebook } from "../generated/perimeters/rulebook.g.ts";

const purposeRules: readonly string[] = [
	"Stated purpose",
	"Every part solves the Purpose",
	"Predictable user-facing behavior",
	"No speculative portability",
	"Keep pull requests small",
	"Make it work first",
];

const purposeRulesAfterTheFirst: readonly string[] = purposeRules.slice(1);

const otherRules: readonly string[] = ["Wrap primitives", "Available"];

const everyRule: readonly string[] = [...purposeRules, ...otherRules];

const everyRuleAfterTheFirst: readonly string[] = [
	...otherRules,
	...purposeRulesAfterTheFirst,
];

const rulebookSample: Rulebook = {
	rules: [
		...purposeRules.map((id: string) => ({
			id,
			marker: "MUST" as const,
			group: "Purpose",
			parent: "Do One Thing",
			body: "State the [[Purpose]] of every [[Change]].\n",
		})),
		{
			id: "Wrap primitives",
			marker: "MUST",
			group: "Types",
			parent: "Do One Thing",
			body: "Wrap a [[Primitive]].\n",
		},
		{
			id: "Available",
			marker: "MUST NOT",
			group: "Reuse",
			parent: "Do One Thing",
			body: "Adopt existing code.\n",
		},
	],
	principles: [
		{
			id: "Do One Thing",
			parent: "One concern, one owner",
			body: "Make each change minimal.\n",
		},
	],
	definitions: [
		{ id: "Pull request", specification: "A change proposed for merging.\n" },
		{ id: "Ledger", specification: "What a review has recorded.\n" },
	],
	assigned: {
		acknowledgementRequest:
			"Acknowledge these instructions by sending exactly this sentence with the ack command: By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
		kinds: {
			rules: { task: "Probe the change against every rule" },
			reuse: { task: "Probe the change and search the web" },
		},
		probes: [
			{ name: "purpose", group: "Purpose", kind: "rules" },
			{ name: "types", group: "Types", kind: "rules" },
			{ name: "reuse", group: "Reuse", kind: "reuse" },
		],
	},
	usage: ["instructions <probe>: answers the instructions of the probe."],
};

export { everyRule, everyRuleAfterTheFirst, purposeRules, rulebookSample };
