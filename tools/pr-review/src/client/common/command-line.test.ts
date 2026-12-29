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
import type { RequestedContextOutput } from "../../generated/domain/domain.g.ts";
import {
	ackCommandOf,
	commandLineOf,
	defineCommandOf,
	dispatchCommandOf,
	prepareCommandOf,
	rulesCommandOf,
	statusCommandOf,
} from "./command-line.ts";
import { ProbeHandle } from "./probe-handle.ts";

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
	`{"url":"${url}","workdir":"${workdir}"}`;

const dispatchJson = (session: string): string =>
	`{"session":"${session}","contextFiles":["src/caller.ts"],"spawn":${spawnJson}}`;

const workPath = "/work/s__%2Frepo%40a..b";
const workSession = Effect.runSync(Session.from(workPath));

it("the arguments of prepare decode target URL and workdir", () => {
	const dir = mkdtempSync(join(tmpdir(), "cmd-prepare-"));
	const prepared = Effect.runSync(
		prepareCommandOf([prepareJson("https://host.test/change", dir)]),
	);

	assert.deepEqual(
		[
			prepared.targetUrl(),
			prepared.directory().format((p) => p.startsWith(dir)),
		],
		[TargetUrl.of("https://host.test/change"), true],
	);
});

it("the arguments of dispatch decode session, contextFiles, and spawn", () => {
	const [dispatched, selection, spawn] = Effect.runSync(
		dispatchCommandOf([dispatchJson(workPath)]),
	);
	const paths: string[] = [];
	selection.deliverTo({
		acceptRequested: (req: RequestedContextOutput): void => {
			paths.push(...req.paths);
		},
	});

	assert.deepEqual(
		[dispatched, paths, spawn.template[0], spawn.models.fast],
		[workSession, ["src/caller.ts"], "claude", "sonnet"],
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

it("prepare and dispatch fail with notValid carrying prettified Zod and JSON diagnostic details", () => {
	const [badKind, badMsg] = prepareFailure(["one"]);
	const [urlKind, urlMsg] = prepareFailure([prepareJson("", "/work")]);
	const badDispatchPayload = [
		'{"session":"/work/s__%2Frepo%40a..b",',
		'"contextFiles":["../escape.ts"],',
		'"spawn":{"template":[""],"models":{"fast":"s","reasoning":"o"},',
		'"permissions":{"review-tool":[],"repo-read":[],"web":[]}}}',
	].join("");
	const badDispatch = Effect.runSync(
		Effect.flip(dispatchCommandOf([badDispatchPayload])),
	);

	assert.deepEqual(
		[
			badKind,
			badMsg.includes("JSON"),
			urlKind,
			urlMsg.includes("✖") && urlMsg.includes("url"),
			badDispatch.match({ notValid: (): string => "notValid" }),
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

const handle = ProbeHandle.from(
	Buffer.from(`Purpose\n${workPath}`).toString("base64url"),
);
const emptyHandle = ProbeHandle.from("");

it("the client probe handle gives the probe", () => {
	assert.deepEqual(Effect.runSync(rulesCommandOf(handle)), [
		"Purpose",
		workSession,
	]);
});

it("an empty probe handle is not valid", () => {
	const refused = Effect.runSync(Effect.flip(rulesCommandOf(emptyHandle)));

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
