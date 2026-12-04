import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid } from "../domain/not-valid.ts";
import { sessionAt } from "../domain/sample.test-support.ts";
import { Session } from "../domain/session.ts";
import { decodePrepareRequest } from "./main/prepare-request.ts";
import { decodeStatusRequest } from "./main/status-request.ts";
import {
	decodePlaceSession,
	decodeWorkdirSession,
	encodePlaceSession,
} from "./persistence/session-place.ts";

it("a review gets a directory of its own inside the workdir the agent chose", () => {
	const chosen = mkdtempSync(join(tmpdir(), "session-"));
	const directory = Effect.runSync(
		decodePrepareRequest({
			url: "https://host.test/change",
			workdir: chosen,
		}).pipe(
			Effect.flatMap(({ workdir }) => decodeWorkdirSession(workdir)),
			Effect.flatMap(encodePlaceSession),
		),
	);

	assert.equal(directory.startsWith(`${chosen}/`), true);
});

it("what status is asked with leads back to the same session", () => {
	const asked = {
		session: Session.directoryOf(sessionAt("/work/review")).path,
	};

	assert.equal(
		Effect.runSync(
			decodeStatusRequest(asked).pipe(Effect.flatMap(encodePlaceSession)),
		),
		"/work/review",
	);
});

it("a place that is no directory makes no session", () => {
	const failed = Effect.runSync(Effect.flip(decodePlaceSession("")));

	assert.equal(failed instanceof NotValid, true);
});
