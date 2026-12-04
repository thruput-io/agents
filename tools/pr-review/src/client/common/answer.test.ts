import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encodePrepareResponse } from "../../codecs/main/prepare-response.ts";
import { encodeStatusResponse } from "../../codecs/main/status-response.ts";
import { encodeAckResponse } from "../../codecs/sub/ack-response.ts";
import { encodeDefineResponse } from "../../codecs/sub/define-response.ts";
import {
	decodeRulebook,
	decodeTask,
	encodeInstructionsResponse,
} from "../../codecs/sub/instructions-response.ts";
import { encodeNextResponse } from "../../codecs/sub/next-response.ts";
import { encodePrevResponse } from "../../codecs/sub/prev-response.ts";
import { encodeReportResponse } from "../../codecs/sub/report-response.ts";
import { encodeRulesResponse } from "../../codecs/sub/rules-response.ts";
import { AlreadyReviewed } from "../../domain/already-reviewed.ts";
import { HostError } from "../../domain/host-error.ts";
import { NoPage } from "../../domain/no-page.ts";
import { NoReview } from "../../domain/no-review.ts";
import { NotAcknowledged } from "../../domain/not-acknowledged.ts";
import { NotAssigned } from "../../domain/not-assigned.ts";
import { NotDefined } from "../../domain/not-defined.ts";
import { NotStarted } from "../../domain/not-started.ts";
import { NotValid } from "../../domain/not-valid.ts";
import { Refused } from "../../domain/refused.ts";
import { probeSample } from "../../domain/sample.test-support.ts";
import { TooLarge } from "../../domain/too-large.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import { usageIn } from "./answer.ts";

const fourEmptyParts = {
	workflow: ["a step"],
	context: "a task",
	usage: ["a command"],
	request: "a request",
};

const instructions = decodeTask({
	probe: probeSample("probe-1"),
	workflow: ["a step"],
	context: "a task",
	usage: ["a command"],
	request: "a request",
	rulebook: decodeRulebook([]),
	group: "Purpose",
}).instructions();

const failedOf = <Success, Failure>(
	effect: Effect.Effect<Success, Failure>,
): Failure => Effect.runSync(Effect.flip(effect));

it("a sub agent that is not ready is answered the instructions", () => {
	assert.deepEqual(
		failedOf(encodeAckResponse(Effect.fail(instructions))),
		fourEmptyParts,
	);
	assert.deepEqual(
		failedOf(encodeReportResponse(Effect.fail(instructions))),
		fourEmptyParts,
	);
});

it("a sub agent refused for another reason is answered that reason", () => {
	assert.deepEqual(
		failedOf(encodeAckResponse(Effect.fail(NoReview.create()))),
		{
			failure: "noReview",
		},
	);
	assert.deepEqual(
		failedOf(encodeReportResponse(Effect.fail(NotAssigned.create()))),
		{
			failure: "notAssigned",
		},
	);
});

it("every main command failure is answered by its name", () => {
	const actual = [
		failedOf(encodePrepareResponse(Effect.fail(NotValid.create()))),
		failedOf(encodePrepareResponse(Effect.fail(UnknownFormat.create()))),
		failedOf(encodePrepareResponse(Effect.fail(AlreadyReviewed.create()))),
		failedOf(encodePrepareResponse(Effect.fail(TooLarge.create()))),
		failedOf(encodePrepareResponse(Effect.fail(Refused.create()))),
		failedOf(encodePrepareResponse(Effect.fail(HostError.create()))),
		failedOf(encodePrepareResponse(Effect.fail(NotStarted.create()))),
		failedOf(encodePrepareResponse(Effect.fail(NoReview.create()))),
		failedOf(encodePrepareResponse(Effect.fail(WorkdirFailed.create()))),
		failedOf(encodeStatusResponse(Effect.fail(NotValid.create()))),
		failedOf(encodeStatusResponse(Effect.fail(NoReview.create()))),
	].map(({ failure }) => failure);

	assert.deepEqual(actual, [
		"notValid",
		"unknownFormat",
		"alreadyReviewed",
		"tooLarge",
		"refused",
		"hostError",
		"notStarted",
		"noReview",
		"workdirFailed",
		"notValid",
		"noReview",
	]);
});

it("every briefing failure is answered by its name", () => {
	const actual = [
		failedOf(encodeInstructionsResponse(Effect.fail(NotValid.create()))),
		failedOf(encodeInstructionsResponse(Effect.fail(NoReview.create()))),
		failedOf(encodeRulesResponse(Effect.fail(NotValid.create()))),
		failedOf(encodeRulesResponse(Effect.fail(NoReview.create()))),
		failedOf(encodeRulesResponse(Effect.fail(NotAcknowledged.create()))),
		failedOf(encodeDefineResponse(Effect.fail(NotValid.create()))),
		failedOf(encodeDefineResponse(Effect.fail(NoReview.create()))),
		failedOf(encodeDefineResponse(Effect.fail(NotDefined.create()))),
	].map(({ failure }) => failure);

	assert.deepEqual(actual, [
		"notValid",
		"noReview",
		"notValid",
		"noReview",
		"notAcknowledged",
		"notValid",
		"noReview",
		"notDefined",
	]);
});

it("every paging failure is answered by its name", () => {
	const actual = [
		failedOf(encodeNextResponse(Effect.fail(NotValid.create()))),
		failedOf(encodeNextResponse(Effect.fail(NoReview.create()))),
		failedOf(encodeNextResponse(Effect.fail(NotAcknowledged.create()))),
		failedOf(encodeNextResponse(Effect.fail(NoPage.create()))),
		failedOf(encodePrevResponse(Effect.fail(NotValid.create()))),
		failedOf(encodePrevResponse(Effect.fail(NoReview.create()))),
		failedOf(encodePrevResponse(Effect.fail(NotAcknowledged.create()))),
		failedOf(encodePrevResponse(Effect.fail(NoPage.create()))),
	].map(({ failure }) => failure);

	assert.deepEqual(actual, [
		"notValid",
		"noReview",
		"notAcknowledged",
		"noPage",
		"notValid",
		"noReview",
		"notAcknowledged",
		"noPage",
	]);
});

it("every report failure is answered by its name", () => {
	assert.deepEqual(
		[
			failedOf(encodeReportResponse(Effect.fail(NotValid.create()))),
			failedOf(encodeReportResponse(Effect.fail(NoReview.create()))),
			failedOf(encodeReportResponse(Effect.fail(NotAcknowledged.create()))),
			failedOf(encodeReportResponse(Effect.fail(NotAssigned.create()))),
		],
		[
			{ failure: "notValid" },
			{ failure: "noReview" },
			{ failure: "notAcknowledged" },
			{ failure: "notAssigned" },
		],
	);
});

it("how the commands are called is read from the descriptions of a contract", () => {
	assert.deepEqual(
		usageIn({
			info: { description: "a tool" },
			paths: {
				"/rules": {
					put: { operationId: "rules", description: "rules <probe>: answers." },
				},
			},
		}),
		["rules <probe>: answers."],
	);
});
