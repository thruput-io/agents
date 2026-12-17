import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid } from "../../domain/errors.ts";
import { Session } from "../../domain/session.ts";
import { TargetUrl } from "../../domain/target-url.ts";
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

const spawnJson = [
	'{"template":["claude","-p","--model","<model>","<permission>"],',
	'"models":{"fast":"sonnet","reasoning":"opus"},',
	'"permissions":{"review-tool":["probe"],"repo-read":["Read"],"web":["Web"]}}',
].join("");

const prepareJson = (url: string, workdir: string): string =>
	`{"url":"${url}","workdir":"${workdir}","spawn":${spawnJson}}`;

const workPath = "/work/s__%2Frepo%40a..b";
const workSession = Effect.runSync(Session.from(workPath));

it("the arguments of prepare give the target URL, workdir, and spawn template", () => {
	const dir = mkdtempSync(join(tmpdir(), "cmd-prepare-"));
	const [session, spawn] = Effect.runSync(
		prepareCommandOf([prepareJson("https://host.test/change", dir)]),
	);

	assert.deepEqual(
		[
			session.targetUrl(),
			session.directory().format((p) => p.startsWith(dir)),
			spawn.template[0],
			spawn.models.fast,
		],
		[TargetUrl.of("https://host.test/change"), true, "claude", "sonnet"],
	);
});

const prepareFailure = (args: readonly string[]): readonly [string, string] => {
	const refused = Effect.runSync(Effect.flip(prepareCommandOf(args)));
	return [
		refused.match({
			notValid: (): string => "notValid",
			workdirFailed: (): string => "workdirFailed",
		}),
		refused.onCause({
			present: (err: Error): string => err.message,
			absent: (): string => "",
		}),
	];
};

it("prepare fails with notValid carrying prettified Zod and JSON diagnostic details", () => {
	const [badKind, badMsg] = prepareFailure(["one"]);
	const [urlKind, urlMsg] = prepareFailure([prepareJson("", "/work")]);
	const [binKind] = prepareFailure([
		'{"url":"https://host.test/change","workdir":"/work","spawn":{"template":[""],"models":{"fast":"s","reasoning":"o"},"permissions":{"review-tool":[],"repo-read":[],"web":[]}}}',
	]);

	assert.deepEqual(
		[
			badKind,
			badMsg.includes("JSON"),
			urlKind,
			urlMsg.includes("✖") && urlMsg.includes("url"),
			binKind,
		],
		["notValid", true, "notValid", true, "notValid"],
	);
});

it("the session given to status leads to where its review is kept", () => {
	assert.deepEqual(Effect.runSync(statusCommandOf([workPath])), workSession);
});

it("a session that cannot be read is not valid", () => {
	const refused = Effect.runSync(Effect.flip(statusCommandOf(["none"])));

	assert.equal(refused, NotValid);
});

const handle = Buffer.from(`Purpose\n${workPath}`).toString("base64url");

it("the client probe handle gives the probe", () => {
	assert.deepEqual(Effect.runSync(rulesCommandOf(handle)), [
		"Purpose",
		workSession,
	]);
});

it("an empty probe handle is not valid", () => {
	const refused = Effect.runSync(Effect.flip(rulesCommandOf("")));

	assert.equal(refused, NotValid);
});

it("the arguments of define give the probe and the term", () => {
	const [probe, term] = Effect.runSync(defineCommandOf(handle, ["[[Ledger]]"]));

	assert.deepEqual(
		[probe, term],
		[["Purpose", workSession], Effect.runSync(Term.from("ledger"))],
	);
});

it("the sentence of ack is an acknowledgement", () => {
	const [, sentEffect] = Effect.runSync(ackCommandOf(handle, [sentence]));
	const sent = Effect.runSync(sentEffect);

	assert.equal(sent, sentence);
});

it("any other text of ack is no acknowledgement", () => {
	const [, sentEffect] = Effect.runSync(ackCommandOf(handle, ["I read it"]));
	const refused = Effect.runSync(Effect.flip(sentEffect));

	assert.equal(refused, NotValid);
});

it("report decodes violation CommandReport JSON into Probe and Verdict", () => {
	const payload =
		'{"rule":"Stated purpose","anchor":"a.ts:1","description":"Missing purpose"}';
	const [probe, verdict] = Effect.runSync(reportCommandOf(handle, [payload]));

	assert.deepEqual(
		[probe, verdict.raw()],
		[
			["Purpose", workSession],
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
		reportCommandOf(handle, ['{"rule":"Delete unused","verdict":"clean"}']),
	);
	const [, notApplicable] = Effect.runSync(
		reportCommandOf(handle, ['{"rule":"Available","verdict":"N/A"}']),
	);

	assert.deepEqual(
		[clean.raw(), notApplicable.raw()],
		[
			{ ruleId: "Delete unused", type: "clean" },
			{ ruleId: "Available", type: "notApplicable" },
		],
	);
});

it("report with invalid JSON or wrong shape is not valid", () => {
	assert.equal(
		Effect.runSync(Effect.flip(reportCommandOf(handle, ["not-json"]))),
		NotValid,
	);
	assert.equal(
		Effect.runSync(Effect.flip(reportCommandOf(handle, []))),
		NotValid,
	);
});
