import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { sessionAt } from "./session.test-support.ts";
import {
	decodeAskedSession,
	decodePlaceSession,
	decodePrepare,
	decodeWorkdirSession,
	encodeAskedSession,
	encodePlaceSession,
} from "./session.ts";

const id = "00000000-0000-4000-8000-000000000000";

it("a review gets a directory of its own inside the workdir the agent chose", () => {
	const chosen = mkdtempSync(join(tmpdir(), "session-"));
	const { session, directory } = encodePlaceSession(
		decodeWorkdirSession(
			Effect.runSync(
				decodePrepare({
					url: "https://host.test/change",
					workdir: chosen,
				}),
			).workdir,
		),
	);

	assert.equal(directory, `${chosen}/${session}`);
});

it("what status is asked with leads back to the same session", () => {
	const asked = encodeAskedSession(sessionAt("/work/review"));

	assert.deepEqual(encodePlaceSession(decodeAskedSession(asked)), {
		session: id,
		directory: "/work/review",
	});
});

it("a place that is no directory makes no session", () => {
	assert.throws(() => decodePlaceSession({ session: id, directory: "" }));
});
