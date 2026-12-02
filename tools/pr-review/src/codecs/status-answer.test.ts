import assert from "node:assert/strict";
import { test as it } from "node:test";
import { HostError } from "../domain/host-error.ts";
import { Posted } from "../domain/posted.ts";
import { ReviewStatus } from "../domain/review-status.ts";
import { ruleSample, sessionSample } from "../domain/sample.test-support.ts";
import { AskedSessionCodec } from "./session.ts";
import { StatusAnswerCodec } from "./status-answer.ts";

const { session } = AskedSessionCodec.encode(sessionSample());

it("a status says what is left, that nothing was posted, and the session", () => {
	const answer = StatusAnswerCodec.encode({
		session: sessionSample(),
		status: ReviewStatus.of([ruleSample("A rule")], []),
	});

	assert.deepEqual(answer, {
		session,
		remaining: ["A rule"],
		posted: false,
		postFailed: false,
	});
});

it("a status says that the review was posted", () => {
	const answer = StatusAnswerCodec.encode({
		session: sessionSample(),
		status: ReviewStatus.of([], [Posted.create()]),
	});

	assert.deepEqual(answer, {
		session,
		remaining: [],
		posted: true,
		postFailed: false,
	});
});

it("a status says that posting failed", () => {
	const answer = StatusAnswerCodec.encode({
		session: sessionSample(),
		status: ReviewStatus.of([], [HostError.create()]),
	});

	assert.deepEqual(answer, {
		session,
		remaining: [],
		posted: false,
		postFailed: true,
	});
});
