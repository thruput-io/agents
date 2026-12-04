import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid } from "../../domain/not-valid.ts";
import { rulebookOf } from "./rule-files.ts";

const documents = {
	rules: {
		rules: [
			{
				id: "Stated purpose",
				marker: "MUST",
				group: "Purpose",
				parent: "Do One Thing",
				body: "State the [[Purpose]].",
			},
		],
	},
	principles: {
		principles: [
			{ id: "Do One Thing", parent: "One owner", body: "One thing." },
		],
	},
	rationales: {
		rationales: [
			{
				id: "One owner",
				parent: "Easy to Change",
				body: "One concern per module.",
			},
		],
	},
	definitions: {
		definitions: [{ id: "Ledger", specification: "What is recorded." }],
	},
	probes: {
		acknowledgementRequest: "Send the sentence",
		acknowledgementSentence:
			"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
		workflow: ["Step one"],
		probes: [
			{
				name: "purpose",
				group: "Purpose",
				surface: "diff",
				permissions: ["review-tool"],
				workflow: ["Page with next"],
				task: "Probe it",
			},
		],
	},
};

it("the rule files and the probes file are read into one rule data with how the commands are called", () => {
	assert.deepEqual(Effect.runSync(rulebookOf(documents, ["a command"])), {
		rules: documents.rules.rules,
		principles: documents.principles.principles,
		rationales: documents.rationales.rationales,
		definitions: documents.definitions.definitions,
		assigned: documents.probes,
		usage: ["a command"],
	});
});

it("a probes file with a probe name that is not lower case words is refused", () => {
	const failed = Effect.runSync(
		Effect.flip(
			rulebookOf(
				{
					...documents,
					probes: {
						...documents.probes,
						probes: [{ ...documents.probes.probes[0], name: "Purpose 1" }],
					},
				},
				[],
			),
		),
	);

	assert.equal(failed instanceof NotValid, true);
});
