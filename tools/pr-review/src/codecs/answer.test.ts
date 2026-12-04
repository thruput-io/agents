import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Forward } from "../domain/forward.ts";
import { PageView } from "../domain/page-view.ts";
import {
	definitionOf,
	pageOf,
	probeSample,
	ruleSample,
} from "../domain/sample.test-support.ts";
import { encodeAckResponse } from "./sub/ack-response.ts";
import { encodeDefineResponse } from "./sub/define-response.ts";
import {
	decodeRulebook,
	decodeTask,
	encodeInstructionsResponse,
} from "./sub/instructions-response.ts";
import { encodeNextResponse } from "./sub/next-response.ts";
import { encodeRulesResponse } from "./sub/rules-response.ts";

const fourEmptyParts = {
	workflow: ["a step"],
	context: "a task",
	usage: ["a command"],
	request: "a request",
};

it("rules are answered using the governance rule shape as-is", () => {
	assert.deepEqual(
		Effect.runSync(
			encodeRulesResponse(Effect.succeed([ruleSample("Stated purpose")])),
		),
		{
			rules: [ruleSample("Stated purpose")],
		},
	);
});

it("a standing is answered by the ids of the rules left", () => {
	assert.deepEqual(
		Effect.runSync(
			encodeAckResponse(Effect.succeed([ruleSample("Delete unused")])),
		),
		{
			remaining: ["Delete unused"],
		},
	);
});

it("a definition is answered as its text", () => {
	assert.equal(
		Effect.runSync(
			encodeDefineResponse(Effect.succeed(definitionOf("a definition"))),
		),
		"a definition",
	);
});

it("a page view is answered with its 1-based page number, total, and content", () => {
	const page = pageOf("a page");

	assert.deepEqual(
		Effect.runSync(
			encodeNextResponse(
				Effect.succeed(PageView.of(page, [Forward.create()], [page])),
			),
		),
		{ page: 1, total: 1, content: "a page" },
	);
});

it("instructions are answered by their four parts", () => {
	const instructions = decodeTask({
		probe: probeSample("probe-1"),
		workflow: ["a step"],
		context: "a task",
		usage: ["a command"],
		request: "a request",
		rulebook: decodeRulebook([]),
		group: "Purpose",
	}).instructions();

	assert.deepEqual(
		Effect.runSync(encodeInstructionsResponse(Effect.succeed(instructions))),
		fourEmptyParts,
	);
});
