import assert from "node:assert/strict";
import { test as it } from "node:test";
import {
	instructionsSample,
	ruleSample,
} from "../domain/sample.test-support.ts";
import {
	encodeInstructionsAnswer,
	encodeRulesAnswer,
	encodeStandingAnswer,
} from "./answer.ts";
import {
	decodeDefinition,
	decodePage,
	encodeDefinition,
	encodePage,
} from "./domain-codecs.ts";

const fourEmptyParts = {
	workflow: ["a step"],
	context: "a task",
	usage: ["a command"],
	request: "a request",
};

it("rules are answered by their ids", () => {
	assert.deepEqual(encodeRulesAnswer([ruleSample("Stated purpose")]), {
		rules: ["Stated purpose"],
	});
});

it("a standing is answered by the ids of the rules left", () => {
	assert.deepEqual(encodeStandingAnswer([ruleSample("Delete unused")]), {
		remaining: ["Delete unused"],
	});
});

it("a definition is answered as its text", () => {
	assert.equal(
		encodeDefinition(decodeDefinition("a definition")),
		"a definition",
	);
});

it("a page is answered as its text", () => {
	assert.equal(encodePage(decodePage("a page")), "a page");
});

it("instructions are answered by their four parts", () => {
	assert.deepEqual(
		encodeInstructionsAnswer(instructionsSample()),
		fourEmptyParts,
	);
});
