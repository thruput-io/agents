import assert from "node:assert/strict";
import { test as it } from "node:test";
import {
	instructionsSample,
	ruleSample,
} from "../domain/sample.test-support.ts";
import {
	definitionAnswer,
	instructionsAnswer,
	pageAnswer,
	rulesAnswer,
	standingAnswer,
} from "./answer.ts";
import { DefinitionCodec, PageCodec } from "./values.ts";

const fourEmptyParts = {
	workflow: ["a step"],
	context: "a task",
	usage: ["a command"],
	request: "a request",
};

it("rules are answered by their ids", () => {
	assert.deepEqual(rulesAnswer([ruleSample("Stated purpose")]), {
		rules: ["Stated purpose"],
	});
});

it("a standing is answered by the ids of the rules left", () => {
	assert.deepEqual(standingAnswer([ruleSample("Delete unused")]), {
		remaining: ["Delete unused"],
	});
});

it("a definition is answered as an object without properties", () => {
	assert.equal(
		definitionAnswer(DefinitionCodec.decode("a definition")),
		"a definition",
	);
});

it("a page is answered as its text", () => {
	assert.equal(pageAnswer(PageCodec.decode("a page")), "a page");
});

it("instructions are answered by their four parts", () => {
	assert.deepEqual(instructionsAnswer(instructionsSample()), fourEmptyParts);
});
