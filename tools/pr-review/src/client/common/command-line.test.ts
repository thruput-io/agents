import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid, WorkdirFailed } from "../../domain/errors.ts";
import { Term } from "../../domain/term.ts";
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

	assert.equal(refused instanceof Error, true);
});

it("the arguments of prepare give the target URL and the workdir", () => {
	const chosen = mkdtempSync(join(tmpdir(), "cmd-"));
	const [url, workdir] = Effect.runSync(
		prepareCommandOf(["https://host.test/change", chosen]),
	);

	assert.deepEqual(
		[url.address(), workdir],
		["https://host.test/change", chosen],
	);
});

it("prepare fails with workdir failed when the workdir cannot be written", () => {
	const refused = Effect.runSync(
		Effect.flip(
			prepareCommandOf(["https://host.test/change", "/dev/null/workdir"]),
		),
	);

	assert.equal(refused, WorkdirFailed);
});

it("arguments of prepare of another shape are not valid", () => {
	const refused = Effect.runSync(Effect.flip(prepareCommandOf(["one"])));

	assert.equal(refused, NotValid);
});

it("an empty target URL is not valid", () => {
	const refused = Effect.runSync(Effect.flip(prepareCommandOf(["", "/work"])));

	assert.equal(refused, NotValid);
});

it("the session given to status leads to where its review is kept", () => {
	assert.equal(Effect.runSync(statusCommandOf(["/work"])), "/work");
});

it("a session that cannot be read is not valid", () => {
	const refused = Effect.runSync(Effect.flip(statusCommandOf(["none"])));

	assert.equal(refused, NotValid);
});

const handle = Buffer.from("Purpose\n/work").toString("base64url");

it("the argument of a probe command gives the probe", () => {
	assert.deepEqual(Effect.runSync(rulesCommandOf([handle])), [
		"Purpose",
		"/work",
	]);
});

it("a probe command without its probe is not valid", () => {
	const refused = Effect.runSync(Effect.flip(rulesCommandOf([])));

	assert.equal(refused, NotValid);
});

it("the arguments of define give the probe and the term", () => {
	const [probe, term] = Effect.runSync(defineCommandOf([handle, "[[Ledger]]"]));

	assert.deepEqual(
		[probe, term],
		[["Purpose", "/work"], Term.of(Symbol.for("ledger"))],
	);
});

it("the sentence of ack is an acknowledgement", () => {
	const [, sentEffect] = Effect.runSync(ackCommandOf([handle, sentence]));
	const sent = Effect.runSync(sentEffect);

	assert.equal(sent, sentence);
});

it("any other text of ack is no acknowledgement", () => {
	const [, sentEffect] = Effect.runSync(ackCommandOf([handle, "I read it"]));
	const refused = Effect.runSync(Effect.flip(sentEffect));

	assert.equal(refused, NotValid);
});

it("report decodes violation CommandReport JSON into Probe and Verdict", () => {
	const payload = `{"probe":"${handle}","rule":"Stated purpose","anchor":"a.ts:1","description":"Missing purpose"}`;
	const [probe, verdict] = Effect.runSync(reportCommandOf([payload]));

	assert.deepEqual(
		[probe, verdict],
		[
			["Purpose", "/work"],
			{
				ruleId: "Stated purpose",
				type: "violation",
				description: "Missing purpose",
				anchor: { file: "a.ts", line: 1 },
			},
		],
	);
});

it("report decodes clean and N/A CommandReport JSON into Probe and Verdict", () => {
	const [, clean] = Effect.runSync(
		reportCommandOf([
			`{"probe":"${handle}","rule":"Delete unused","verdict":"clean"}`,
		]),
	);
	const [, notApplicable] = Effect.runSync(
		reportCommandOf([
			`{"probe":"${handle}","rule":"Available","verdict":"N/A"}`,
		]),
	);

	assert.deepEqual(
		[clean, notApplicable],
		[
			{ ruleId: "Delete unused", type: "clean" },
			{ ruleId: "Available", type: "notApplicable" },
		],
	);
});

it("report with invalid JSON or wrong shape is not valid", () => {
	assert.equal(
		Effect.runSync(Effect.flip(reportCommandOf(["not-json"]))),
		NotValid,
	);
	assert.equal(Effect.runSync(Effect.flip(reportCommandOf([]))), NotValid);
});
