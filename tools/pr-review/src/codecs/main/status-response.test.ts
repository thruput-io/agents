import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid } from "../../domain/errors.ts";
import { encode } from "./status-response.ts";

it("status response encodes notValid failure", () => {
	assert.deepEqual(Effect.runSync(Effect.flip(encode(Effect.fail(NotValid)))), {
		failure: "notValid",
	});
});
