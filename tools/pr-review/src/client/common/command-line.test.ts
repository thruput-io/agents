import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { decodeTermSlug } from "../../codecs/sub/define-request.ts";
import { Acknowledgement } from "../../domain/acknowledgement.ts";
import { createdDirCodec } from "../../domain/created-dir.ts";
import { NotValid } from "../../domain/not-valid.ts";
import { probeCodec } from "../../domain/probe.ts";
import {
	cleanOf,
	notApplicableOf,
	sessionAt,
	violationOf,
} from "../../domain/sample.test-support.ts";
import { Session } from "../../domain/session.ts";
import { targetUrlCodec } from "../../domain/target-url.ts";
import { workdirCodec } from "../../domain/workdir.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import {
	ackCommandOf,
	commandLineOf,
	defineCommandOf,
	prepareCommandOf,
	reportCommandOf,
	rulesCommandOf,
	statusCommandOf,
} from "./command-line.ts";

const sentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";

it("a command line gives the name and the arguments after it", () => {
	assert.deepEqual(Effect.runSync(commandLineOf(["prepare", "one", "two"])), {
		name: "prepare",
		commandArguments: ["one", "two"],
	});
});

it("an empty command line is not valid", () => {
	const refused = Effect.runSync(Effect.flip(commandLineOf([])));

	assert.equal(refused instanceof NotValid, true);
});

it("the arguments of prepare give the target URL and the workdir", () => {
	const chosen = mkdtempSync(join(tmpdir(), "cmd-"));
	const command = Effect.runSync(
		prepareCommandOf(["https://host.test/change", chosen]),
	);

	assert.deepEqual(
		[
			Effect.runSync(targetUrlCodec.encode(command.url)),
			Effect.runSync(workdirCodec.encode(command.workdir)),
		],
		["https://host.test/change", chosen],
	);
});

it("prepare fails with workdir failed when the workdir cannot be written", () => {
	const refused = Effect.runSync(
		Effect.flip(
			prepareCommandOf(["https://host.test/change", "/dev/null/workdir"]),
		),
	);

	assert.deepEqual(refused, WorkdirFailed.create());
});

it("arguments of prepare of another shape are not valid", () => {
	const refused = Effect.runSync(Effect.flip(prepareCommandOf(["one"])));

	assert.equal(refused instanceof NotValid, true);
});

it("an empty target URL is not valid", () => {
	const refused = Effect.runSync(Effect.flip(prepareCommandOf(["", "/work"])));

	assert.equal(refused instanceof NotValid, true);
});

it("the session given to status leads to where its review is kept", () => {
	const token = Effect.runSync(
		createdDirCodec.encode(Session.directoryOf(sessionAt("/work"))),
	);
	const workdir = Effect.runSync(statusCommandOf([token]));

	assert.equal(
		Effect.runSync(createdDirCodec.encode(Session.directoryOf(workdir))),
		"/work",
	);
});

it("a session that cannot be read is not valid", () => {
	const refused = Effect.runSync(Effect.flip(statusCommandOf(["none"])));

	assert.deepEqual(refused, NotValid.create());
});

it("the argument of a probe command gives the probe", () => {
	const probe = Effect.runSync(rulesCommandOf(["probe-1"]));

	assert.equal(Effect.runSync(probeCodec.encode(probe)), "probe-1");
});

it("a probe command without its probe is not valid", () => {
	const refused = Effect.runSync(Effect.flip(rulesCommandOf([])));

	assert.equal(refused instanceof NotValid, true);
});

it("the arguments of define give the probe and the term", () => {
	const command = Effect.runSync(defineCommandOf(["probe-1", "[[Ledger]]"]));

	assert.deepEqual(
		[Effect.runSync(probeCodec.encode(command.probe)), command.term],
		["probe-1", Effect.runSync(decodeTermSlug("ledger"))],
	);
});

it("the sentence of ack is an acknowledgement", () => {
	const command = Effect.runSync(ackCommandOf(["probe-1", sentence]));
	const sent = Effect.runSync(command.sent);

	assert.deepEqual(sent, Acknowledgement.create());
});

it("any other text of ack is no acknowledgement", () => {
	const command = Effect.runSync(ackCommandOf(["probe-1", "I read it"]));
	const refused = Effect.runSync(Effect.flip(command.sent));

	assert.equal(refused instanceof NotValid, true);
});

it("report decodes violation CommandReport JSON into Probe and Verdict", () => {
	const payload =
		'{"probe":"probe-1","rule":"Stated purpose","anchor":"a.ts:1","description":"Missing purpose"}';
	const command = Effect.runSync(reportCommandOf([payload]));

	assert.deepEqual(
		[Effect.runSync(probeCodec.encode(command.probe)), command.verdict],
		["probe-1", violationOf("Stated purpose", "a.ts:1", "Missing purpose")],
	);
});

it("report decodes clean and N/A CommandReport JSON into Probe and Verdict", () => {
	const clean = Effect.runSync(
		reportCommandOf([
			'{"probe":"probe-1","rule":"Delete unused","verdict":"clean"}',
		]),
	);
	const notApplicable = Effect.runSync(
		reportCommandOf(['{"probe":"probe-1","rule":"Available","verdict":"N/A"}']),
	);

	assert.deepEqual(
		[clean.verdict, notApplicable.verdict],
		[cleanOf("Delete unused"), notApplicableOf("Available")],
	);
});

it("report with invalid JSON or wrong shape is not valid", () => {
	assert.equal(
		Effect.runSync(Effect.flip(reportCommandOf(["not-json"]))) instanceof
			NotValid,
		true,
	);
	assert.equal(
		Effect.runSync(Effect.flip(reportCommandOf([]))) instanceof NotValid,
		true,
	);
});
