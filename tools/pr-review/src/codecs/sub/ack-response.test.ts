import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid } from "../../domain/errors.ts";
import { Instructions } from "../../domain/instructions.ts";
import { encode } from "./ack-response.ts";

const expectedRequest = [
	"Acknowledgement rejected: the argument sent to ack did not match the required sentence.",
	"Pass the exact sentence verbatim as a single quoted argument to ack.",
	"ack request",
].join(" ");

it("ack response encodes clear rejection message on mismatch and notValid failure", () => {
	const unready = Instructions.of([
		["ack step"],
		"ack context",
		["ack usage"],
		"ack request",
	]);

	assert.deepEqual(
		[
			Effect.runSync(Effect.flip(encode(Effect.fail(unready)))),
			Effect.runSync(Effect.flip(encode(Effect.fail(NotValid)))),
		],
		[
			{
				workflow: ["ack step"],
				context: "ack context",
				usage: ["ack usage"],
				request: expectedRequest,
			},
			{ failure: "notValid" },
		],
	);
});
