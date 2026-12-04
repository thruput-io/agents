import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { createdDirCodec } from "../domain/created-dir.ts";
import { HostError } from "../domain/host-error.ts";
import { Posted } from "../domain/posted.ts";
import { ReviewStatus } from "../domain/review-status.ts";
import { ruleSample, sessionAt } from "../domain/sample.test-support.ts";
import { Session } from "../domain/session.ts";
import { encodePrepareResponse } from "./main/prepare-response.ts";

const sessionValue = sessionAt("/work");
const session = Effect.runSync(
	createdDirCodec.encode(Session.directoryOf(sessionValue)),
);

it("a status says what is left, that posting is pending, and the session", () => {
	const answer = Effect.runSync(
		encodePrepareResponse(
			Effect.succeed({
				session: sessionValue,
				status: ReviewStatus.of([ruleSample("A rule")], []),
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
