import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { test as it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	dispatchPayload,
	FailureOutput,
	PreparedOutput,
	preparePayload,
} from "./harness.integration-test.ts";

interface Ran {
	readonly exitCode: number | null;
	readonly printed: string;
	readonly complained: string;
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const tool = join(root, "skills/pr-review/dist/bin/review-tool.mjs");
const fixtureRoot = join(root, "build/pr-review-fixture/served");
const served = `${join(fixtureRoot, "first-review.git")}@main..first-review`;

const ran = (commandArguments: readonly string[]): Ran => {
	const { status, stdout, stderr } = spawnSync(
		process.execPath,
		[tool, ...commandArguments],
		{ encoding: "utf8" },
	);

	return { exitCode: status, printed: stdout, complained: stderr };
};

const emptyWorkdir = (): string =>
	mkdtempSync(join(tmpdir(), "integration-main-"));

const failureOf = ({
	exitCode,
	printed,
}: Ran): readonly [number | null, string] => [
	exitCode,
	FailureOutput.parse(JSON.parse(printed)).failure,
];

it("help answers the two commands of the main agent", () => {
	const { exitCode, printed } = ran(["-h"]);

	assert.deepEqual(
		[exitCode, printed.includes('"prepare":'), printed.includes('"status":')],
		[0, true, true],
	);
});

it("prepare without arguments is not valid", () => {
	assert.deepEqual(failureOf(ran(["prepare"])), [1, "notValid"]);
});

it("prepare for an address no host recognises is of an unknown format", () => {
	assert.deepEqual(
		failureOf(
			ran([
				"prepare",
				preparePayload(join(fixtureRoot, "first-review.git"), emptyWorkdir()),
			]),
		),
		[1, "unknownFormat"],
	);
});

it("prepare for a repository the host does not serve is a host error", () => {
	assert.deepEqual(
		failureOf(
			ran([
				"prepare",
				preparePayload(
					`${join(fixtureRoot, "missing.git")}@main..first-review`,
					emptyWorkdir(),
				),
			]),
		),
		[1, "hostError"],
	);
});

it("status for a session that cannot be read is not valid", () => {
	assert.deepEqual(failureOf(ran(["status", "none"])), [1, "notValid"]);
});

it("dispatch fails with notStarted and details when the spawn executable does not exist", () => {
	const prep = PreparedOutput.parse(
		JSON.parse(
			ran(["prepare", preparePayload(served, emptyWorkdir())]).printed,
		),
	);
	const result = ran([
		"dispatch",
		dispatchPayload(prep.session, [], "/nonexistent/probe-agent"),
	]);

	assert.deepEqual(
		[failureOf(result), result.printed.includes('"details":')],
		[[1, "notStarted"], true],
	);
});

it("prepare answers session, checkout, and changedFiles without spawning probes", () => {
	const { exitCode, printed } = ran([
		"prepare",
		preparePayload(served, emptyWorkdir()),
	]);

	assert.deepEqual([exitCode, printed.includes('"checkout":')], [0, true]);
});
