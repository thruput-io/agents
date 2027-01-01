import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { HostError, NotAssigned, NotValid } from "../../domain/errors.ts";
import { Instructions } from "../../domain/instructions.ts";
import { encode } from "./report-response.ts";

it("report response encodes instructions refusal and report failure codes", () => {
	const guidance = Instructions.of([
		["report step"],
		"report context",
		["report usage"],
		"report request",
	]);

	assert.deepEqual(
		[
			Effect.runSync(Effect.flip(encode(Effect.fail(guidance)))),
			Effect.runSync(Effect.flip(encode(Effect.fail(NotValid)))),
			Effect.runSync(Effect.flip(encode(Effect.fail(NotAssigned)))),
			Effect.runSync(Effect.flip(encode(Effect.fail(HostError)))),
		],
		[
			{
				workflow: ["report step"],
				context: "report context",
				usage: ["report usage"],
				request: "report request",
			},
			{ failure: "notValid" },
			{ failure: "notAssigned" },
			{ failure: "notValid" },
		],
	);
});
