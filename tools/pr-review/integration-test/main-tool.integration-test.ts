import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import {
	dispatchPayload,
	FailureOutput,
	fixtureRoot,
	mainBin,
	PreparedOutput,
	preparePayload,
	type Ran,
	runBin,
	served,
	stubAgentBin,
} from "./harness.integration-test.ts";

const ran = (commandArguments: readonly string[]): Ran =>
	runBin(mainBin, commandArguments);

const emptyWorkdir = (): string =>
	mkdtempSync(join(tmpdir(), "integration-main-"));

const failureOf = ({
	exitCode,
	printed,
}: Ran): readonly [number | null, string] => [
	exitCode,
	FailureOutput.parse(JSON.parse(printed)).failure,
];

it("help answers prepare, dispatch, and status commands of the main agent", () => {
	const { exitCode, printed } = ran(["-h"]);

	assert.deepEqual(
		[
			exitCode,
			printed.includes('"prepare":'),
			printed.includes('"dispatch":'),
			printed.includes('"status":'),
		],
		[0, true, true, true],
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

it("prepare unpacks checkout and changedFiles without spawning any probe", () => {
	const prepareResult = ran([
		"prepare",
		preparePayload(served, emptyWorkdir()),
	]);
	const prepared = PreparedOutput.parse(JSON.parse(prepareResult.printed));

	assert.deepEqual(
		[
			prepareResult.exitCode,
			readdirSync(prepared.session).sort(),
			prepared.checkout,
			prepared.changedFiles,
			prepared.threads,
		],
		[
			0,
			["context.yaml", "repo", "threads.yaml", "trace.txt"],
			join(prepared.session, "repo"),
			["src/Orders/OrderService.cs", "src/Orders/PaymentClient.cs"],
			[],
		],
	);
});

const prepareFreshSession = (): string =>
	PreparedOutput.parse(
		JSON.parse(
			ran(["prepare", preparePayload(served, emptyWorkdir())]).printed,
		),
	).session;

it("dispatch rejects invalid contextFiles and missing executables, and succeeds with valid spawn", () => {
	const session = prepareFreshSession();
	const badEscape = ran([
		"dispatch",
		dispatchPayload(session, ["../outside.cs"], stubAgentBin()),
	]);
	const badMissing = ran([
		"dispatch",
		dispatchPayload(session, ["src/Missing.cs"], stubAgentBin()),
	]);
	const badSpawn = ran([
		"dispatch",
		dispatchPayload(session, [], "/nonexistent/probe-agent"),
	]);
	const okDispatch = ran([
		"dispatch",
		dispatchPayload(session, [], stubAgentBin()),
	]);

	assert.deepEqual(
		[
			failureOf(badEscape),
			failureOf(badMissing),
			failureOf(badSpawn),
			badSpawn.printed.includes('"details":'),
			okDispatch.exitCode,
		],
		[[1, "notValid"], [1, "notValid"], [1, "notStarted"], true, 0],
	);
});
