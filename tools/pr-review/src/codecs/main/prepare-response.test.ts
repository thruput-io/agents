import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	HostError,
	NotValid,
	Refused,
	TooLarge,
	UnknownFormat,
	WorkdirFailed,
} from "../../domain/errors.ts";
import { encode } from "./prepare-response.ts";

it("prepare response encodes every prepare failure by its contract code", () => {
	const actual = [
		NotValid,
		UnknownFormat,
		TooLarge,
		Refused,
		HostError,
		WorkdirFailed,
	].map((err) => Effect.runSync(Effect.flip(encode(Effect.fail(err)))));

	assert.deepEqual(actual, [
		{ failure: "notValid" },
		{ failure: "unknownFormat" },
		{ failure: "tooLarge" },
		{ failure: "refused" },
		{ failure: "hostError" },
		{ failure: "workdirFailed" },
	]);
});
