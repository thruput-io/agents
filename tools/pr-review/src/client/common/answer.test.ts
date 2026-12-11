import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode as encodePrepare } from "../../codecs/main/prepare-response.ts";
import { encode as encodeStatus } from "../../codecs/main/status-response.ts";
import { encode as encodeAck } from "../../codecs/sub/ack-response.ts";
import { encode as encodeDefine } from "../../codecs/sub/define-response.ts";
import { encode as encodeInstructions } from "../../codecs/sub/instructions-response.ts";
import { encode as encodePage } from "../../codecs/sub/page-response.ts";
import { encode as encodeReport } from "../../codecs/sub/report-response.ts";
import { encode as encodeRules } from "../../codecs/sub/rules-response.ts";
import {
	AlreadyReviewed,
	HostError,
	NoPage,
	NotAcknowledged,
	NotAssigned,
	NotDefined,
	NotStarted,
	NotValid,
	Refused,
	TooLarge,
	UnknownFormat,
	WorkdirFailed,
} from "../../domain/errors.ts";
import { Instructions } from "../../domain/instructions.ts";

const fourEmptyParts = {
	workflow: ["a step"],
	context: "a task",
	usage: ["a command"],
	request: "a request",
};

const instructions = Instructions.of([
	["a step"],
	"a task",
	["a command"],
	"a request",
]);

const failedOf = <Success, Failure>(
	effect: Effect.Effect<Success, Failure>,
): Failure => Effect.runSync(Effect.flip(effect));

it("a sub agent that is not ready is answered the instructions", () => {
	assert.deepEqual(
		failedOf(encodeAck(Effect.fail(instructions))),
		fourEmptyParts,
	);
	assert.deepEqual(
		failedOf(encodeReport(Effect.fail(instructions))),
		fourEmptyParts,
	);
});

it("a sub agent refused for another reason is answered that reason", () => {
	assert.deepEqual(failedOf(encodeAck(Effect.fail(NotValid))), {
		failure: "notValid",
	});
	assert.deepEqual(failedOf(encodeReport(Effect.fail(NotAssigned))), {
		failure: "notAssigned",
	});
});

it("every main command failure is answered by its name", () => {
	const actual = [
		failedOf(encodePrepare(Effect.fail(NotValid))),
		failedOf(encodePrepare(Effect.fail(UnknownFormat))),
		failedOf(encodePrepare(Effect.fail(AlreadyReviewed))),
		failedOf(encodePrepare(Effect.fail(TooLarge))),
		failedOf(encodePrepare(Effect.fail(Refused))),
		failedOf(encodePrepare(Effect.fail(HostError))),
		failedOf(encodePrepare(Effect.fail(NotStarted))),
		failedOf(encodePrepare(Effect.fail(WorkdirFailed))),
		failedOf(encodeStatus(Effect.fail(NotValid))),
	].map(({ failure }) => failure);

	assert.deepEqual(actual, [
		"notValid",
		"unknownFormat",
		"alreadyReviewed",
		"tooLarge",
		"refused",
		"hostError",
		"notStarted",
		"workdirFailed",
		"notValid",
	]);
});

it("every briefing failure is answered by its name", () => {
	const actual = [
		failedOf(encodeInstructions(Effect.fail(NotValid))),
		failedOf(encodeRules(Effect.fail(NotValid))),
		failedOf(encodeRules(Effect.fail(NotAcknowledged))),
		failedOf(encodeDefine(Effect.fail(NotValid))),
		failedOf(encodeDefine(Effect.fail(NotDefined))),
	].map(({ failure }) => failure);

	assert.deepEqual(actual, [
		"notValid",
		"notValid",
		"notAcknowledged",
		"notValid",
		"notDefined",
	]);
});

it("every paging failure is answered by its name", () => {
	const actual = [
		failedOf(encodePage(Effect.fail(NotValid))),
		failedOf(encodePage(Effect.fail(NotAcknowledged))),
		failedOf(encodePage(Effect.fail(NoPage))),
	].map(({ failure }) => failure);

	assert.deepEqual(actual, ["notValid", "notAcknowledged", "noPage"]);
});

it("every report failure is answered by its name", () => {
	assert.deepEqual(
		[
			failedOf(encodeReport(Effect.fail(NotValid))),
			failedOf(encodeReport(Effect.fail(NotAcknowledged))),
			failedOf(encodeReport(Effect.fail(NotAssigned))),
		],
		[
			{ failure: "notValid" },
			{ failure: "notAcknowledged" },
			{ failure: "notAssigned" },
		],
	);
});
