import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode as encodePrepare } from "../../codecs/main/prepare-response.ts";
import { encode as encodeStatus } from "../../codecs/main/status-response.ts";
import { encode as ackAnswer } from "../../codecs/sub/ack-response.ts";
import { encode as defineAnswer } from "../../codecs/sub/define-response.ts";
import { encode as instructionsAnswer } from "../../codecs/sub/instructions-response.ts";
import { encode as pageAnswer } from "../../codecs/sub/page-response.ts";
import { encode as reportAnswer } from "../../codecs/sub/report-response.ts";
import { encode as rulesAnswer } from "../../codecs/sub/rules-response.ts";
import {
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
		failedOf(ackAnswer(Effect.fail(instructions))),
		fourEmptyParts,
	);
	assert.deepEqual(
		failedOf(reportAnswer(Effect.fail(instructions))),
		fourEmptyParts,
	);
});

it("a sub agent refused for another reason is answered that reason", () => {
	assert.deepEqual(failedOf(ackAnswer(Effect.fail(NotValid))), {
		failure: "notValid",
	});
	assert.deepEqual(failedOf(reportAnswer(Effect.fail(NotAssigned))), {
		failure: "notAssigned",
	});
});

it("every main command failure is answered by its name", () => {
	const actual = [
		failedOf(encodePrepare(Effect.fail(NotValid))),
		failedOf(encodePrepare(Effect.fail(UnknownFormat))),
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
		failedOf(instructionsAnswer(Effect.fail(NotValid))),
		failedOf(rulesAnswer(Effect.fail(NotValid))),
		failedOf(rulesAnswer(Effect.fail(NotAcknowledged))),
		failedOf(defineAnswer(Effect.fail(NotValid))),
		failedOf(defineAnswer(Effect.fail(NotDefined))),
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
		failedOf(pageAnswer(Effect.fail(NotValid))),
		failedOf(pageAnswer(Effect.fail(NotAcknowledged))),
		failedOf(pageAnswer(Effect.fail(NoPage))),
	].map(({ failure }) => failure);

	assert.deepEqual(actual, ["notValid", "notAcknowledged", "noPage"]);
});

it("every report failure is answered by its name", () => {
	assert.deepEqual(
		[
			failedOf(reportAnswer(Effect.fail(NotValid))),
			failedOf(reportAnswer(Effect.fail(NotAcknowledged))),
			failedOf(reportAnswer(Effect.fail(NotAssigned))),
		],
		[
			{ failure: "notValid" },
			{ failure: "notAcknowledged" },
			{ failure: "notAssigned" },
		],
	);
});
