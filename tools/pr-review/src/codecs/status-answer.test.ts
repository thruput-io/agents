import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { HostError } from "../domain/host-error.ts";
import { Ledger } from "../domain/ledger.ts";
import { Posted } from "../domain/posted.ts";
import { ReviewStatus } from "../domain/review-status.ts";
import {
	probeSample,
	ruleSample,
	sessionAt,
	taskSample,
} from "../domain/sample.test-support.ts";
import { Session } from "../domain/session.ts";
import { encodePrepareResponse } from "./main/prepare-response.ts";

const sessionValue = sessionAt("/work");
const session: string = Session.directoryOf(sessionValue).path;

it("a status says what is left, that posting is pending, and the session", () => {
	const answer = Effect.runSync(
		encodePrepareResponse(
			Effect.succeed({
				session: sessionValue,
				status: ReviewStatus.of(
					[
						Ledger.of(
							taskSample(probeSample("probe-1"), [ruleSample("A rule")]),
							[],
						),
					],
					[],
				),
			}),
		),
	);

	assert.deepEqual(answer, {
		session,
		remaining: ["A rule"],
		posting: "pending",
	});
});

it("a status says that the review was posted", () => {
	const answer = Effect.runSync(
		encodePrepareResponse(
			Effect.succeed({
				session: sessionValue,
				status: ReviewStatus.of([], [Posted.create()]),
			}),
		),
	);

	assert.deepEqual(answer, {
		session,
		remaining: [],
		posting: "posted",
	});
});

it("a status says that posting failed", () => {
	const answer = Effect.runSync(
		encodePrepareResponse(
			Effect.succeed({
				session: sessionValue,
				status: ReviewStatus.of([], [HostError.create()]),
			}),
		),
	);

	assert.deepEqual(answer, {
		session,
		remaining: [],
		posting: "failed",
	});
});
