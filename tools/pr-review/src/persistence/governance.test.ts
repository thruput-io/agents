import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid } from "../domain/errors.ts";
import { Term } from "../domain/term.ts";
import { loadGovernance } from "./governance.ts";

it("loadGovernance loads rules, probes, and corpus entries from disk", async () => {
	const root = resolve(import.meta.dirname, "../../../../skills/pr-review");
	const gov = await Effect.runPromise(loadGovernance(root));
	const term = Effect.runSync(Term.from("Stated purpose"));
	const entry = Effect.runSync(gov.define(term));
	assert.deepEqual(
		[
			gov.rulesFor("Purpose").length > 0,
			gov.probes().launchTargets().length > 0,
			entry.id,
		],
		[true, true, "Stated purpose"],
	);
});

it("loadGovernance fails with NotValid when the directory does not exist", async () => {
	const missing = mkdtempSync(join(tmpdir(), "gov-missing-"));
	rmSync(missing, { recursive: true, force: true });
	const err = await Effect.runPromise(Effect.flip(loadGovernance(missing)));
	assert.equal(err.match === NotValid.match, true);
});
