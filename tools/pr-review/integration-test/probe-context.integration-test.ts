import assert from "node:assert/strict";
import { test as it } from "node:test";
import { z } from "zod";
import {
	FailureOutput,
	InstructionsOutput,
	prepareSession,
	probeHandleFor,
	runProbe,
} from "./harness.integration-test.ts";

const ContextOutput = z.object({
	files: z.array(
		z.object({
			path: z.string(),
			lines: z.array(z.string()),
		}),
	),
});

const CONTEXT_USAGE =
	"context: answers the collected call-site and verification-code files as { files }.";

it("context command returns empty files array before context selection and is advertised in usage", () => {
	const session = prepareSession();
	const probe = probeHandleFor("Failure Handling", session);
	const told = InstructionsOutput.parse(
		JSON.parse(runProbe(probe, ["instructions"]).printed),
	);
	const ctx = runProbe(probe, ["context"]);
	const parsed = ContextOutput.parse(JSON.parse(ctx.printed));

	assert.deepEqual(
		[told.usage.includes(CONTEXT_USAGE), ctx.exitCode, parsed.files],
		[true, 0, []],
	);
});

it("context command fails with notValid when given an invalid probe handle", () => {
	const bad = runProbe("not-valid-handle", ["context"]);
	const parsed = FailureOutput.parse(JSON.parse(bad.printed));

	assert.deepEqual([bad.exitCode, parsed.failure], [1, "notValid"]);
});
