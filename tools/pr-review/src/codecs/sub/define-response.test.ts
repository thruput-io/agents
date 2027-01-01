import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotDefined, NotValid } from "../../domain/errors.ts";
import { encode } from "./define-response.ts";

it("define response encodes notValid and notDefined failures", () => {
	assert.deepEqual(
		[
			Effect.runSync(Effect.flip(encode(Effect.fail(NotValid)))),
			Effect.runSync(Effect.flip(encode(Effect.fail(NotDefined)))),
		],
		[{ failure: "notValid" }, { failure: "notDefined" }],
	);
});
