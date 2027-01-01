import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NoPage, NotValid } from "../../domain/errors.ts";
import { encode } from "./page-response.ts";

it("page response encodes notValid and noPage failures", () => {
	assert.deepEqual(
		[
			Effect.runSync(Effect.flip(encode(Effect.fail(NotValid)))),
			Effect.runSync(Effect.flip(encode(Effect.fail(NoPage)))),
		],
		[{ failure: "notValid" }, { failure: "noPage" }],
	);
});
