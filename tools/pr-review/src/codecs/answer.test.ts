import assert from "node:assert/strict";
import { test as it } from "node:test";
import {
	instructionsSample,
	ruleSample,
} from "../domain/sample.test-support.ts";
import {
	InstructionsAnswerCodec,
	RulesAnswerCodec,
	StandingAnswerCodec,
} from "./answer.ts";
import { DefinitionCodec, PageCodec } from "./domain-codecs.ts";

const fourEmptyParts = {
	workflow: ["a step"],
	context: "a task",
	usage: ["a command"],
	request: "a request",
};

it("rules are answered by their ids", () => {
	assert.deepEqual(RulesAnswerCodec.encode([ruleSample("Stated purpose")]), {
		rules: ["Stated purpose"],
	});
});

it("a standing is answered by the ids of the rules left", () => {
	assert.deepEqual(StandingAnswerCodec.encode([ruleSample("Delete unused")]), {
		remaining: ["Delete unused"],
	});
});

it("a definition is answered as its text", () => {
	assert.equal(
		DefinitionCodec.encode(DefinitionCodec.decode("a definition")),
		"a definition",
	);
});

it("a page is answered as its text", () => {
	assert.equal(PageCodec.encode(PageCodec.decode("a page")), "a page");
});

it("instructions are answered by their four parts", () => {
	assert.deepEqual(
		InstructionsAnswerCodec.encode(instructionsSample()),
		fourEmptyParts,
	);
});
