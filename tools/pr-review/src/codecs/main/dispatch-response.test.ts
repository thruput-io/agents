import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotStarted, NotValid } from "../../domain/errors.ts";
import { encode } from "./dispatch-response.ts";

it("dispatch response encodes every dispatch failure by its contract code", () => {
	assert.deepEqual(
		[
			Effect.runSync(Effect.flip(encode(Effect.fail(NotValid)))),
			Effect.runSync(Effect.flip(encode(Effect.fail(NotStarted)))),
		],
		[{ failure: "notValid" }, { failure: "notStarted" }],
	);
});
