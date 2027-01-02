import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import {
	chmodSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../domain/directory-path.ts";
import { DomainModel } from "../domain/domain-model.ts";
import { DomainPermissions } from "../domain/domain-permissions.ts";
import { NotStarted } from "../domain/errors.ts";
import { AgentFactory } from "./agent-factory.ts";
import type { SpawnInput } from "./spawn-template.ts";

const EXECUTABLE_MODE = 0o755;
const DECIMAL_RADIX = 10;
const MAX_TIME = 300;
const WAIT_MS = 150;
const EXPECTED_PROMPT =
	"Run node /dist/probe.mjs instructions and follow every instruction it returns.";

const pause = (ms: number): Promise<void> =>
	new Promise<void>((done) => {
		setTimeout(done, ms);
	});

const makeStubBin = (dir: string, name: string): string => {
	const file = join(dir, name);
	const script = [
		"#!/bin/sh",
		'cat > "$PWD/received.txt"',
		'printf "%s:%s" "$customFlag" "$REVIEW_PROBE" > "$PWD/env.txt"',
		"sleep 30",
		"",
	].join("\n");
	writeFileSync(file, script, "utf8");
	chmodSync(file, EXECUTABLE_MODE);
	return file;
};

const spawnInputFor = (bin: string): SpawnInput => ({
	template: [bin, "<model>", "<max-time>", "<permission>"],
	env: { customFlag: "yes" },
	models: { fast: "sonnet", reasoning: "opus" },
	permissions: {
		"review-tool": ["<probe-bin>"],
		"repo-read": [],
		web: [],
	},
});

const readProbeOutputs = async (
	sessionDir: string,
): Promise<readonly [boolean, string, string]> => {
	const pidFile = join(sessionDir, "Contracts", "pid");
	const pid = Number.parseInt(readFileSync(pidFile, "utf8"), DECIMAL_RADIX);
	await pause(WAIT_MS);
	const received = readFileSync(
		join(sessionDir, "Contracts", "received.txt"),
		"utf8",
	);
	const envSeen = readFileSync(
		join(sessionDir, "Contracts", "env.txt"),
		"utf8",
	);
	return [Number.isInteger(pid) && pid > 0, received, envSeen];
};

const runSpawnTest = async (
	binDir: string,
	sessionDir: string,
): Promise<
	readonly [readonly [boolean, string, string], string, string, boolean]
> => {
	const sessionPath = Effect.runSync(DirectoryPath.from(sessionDir));
	const agents = AgentFactory.providerFor(
		spawnInputFor(makeStubBin(binDir, "stub-agent")),
		"/dist/probe.mjs",
	).forSession(sessionPath, MAX_TIME);
	const sub = await Effect.runPromise(
		agents.spawn(
			"Contracts",
			DomainPermissions.of(["review-tool"]),
			DomainModel.from("fast"),
		),
	);
	const outputs = await readProbeOutputs(sessionDir);
	const stopped = await Effect.runPromise(sub.terminate());
	const missing = await Effect.runPromise(
		AgentFactory.subAgent("Purpose", sessionPath).terminate(),
	);
	return [
		outputs,
		stopped,
		missing,
		existsSync(join(sessionDir, "Contracts", "pid")),
	];
};

it("spawns a detached probe process with tinyexec, writes PID, and kills process tree with tree-kill", async () => {
	const binDir = mkdtempSync(join(tmpdir(), "narrow-agent-bin-"));
	const sessionDir = mkdtempSync(join(tmpdir(), "narrow-agent-sess-"));
	const expectedHandle = Buffer.from(`Contracts\n${sessionDir}`).toString(
		"base64url",
	);
	const result = await runSpawnTest(binDir, sessionDir);
	assert.deepEqual(result, [
		[true, EXPECTED_PROMPT, `yes:${expectedHandle}`],
		"Contracts",
		"Purpose",
		false,
	]);
});

const spawnFailOf = (sessionDir: string, bin: string): Promise<NotStarted> =>
	Effect.runPromise(
		Effect.flip(
			AgentFactory.providerFor(spawnInputFor(bin), "/dist/probe.mjs")
				.forSession(Effect.runSync(DirectoryPath.from(sessionDir)), MAX_TIME)
				.spawn(
					"Contracts",
					DomainPermissions.of(["review-tool"]),
					DomainModel.from("fast"),
				),
		),
	);

it("fails with NotStarted and details when binary is missing or exits with stderr", async () => {
	const binDir = mkdtempSync(join(tmpdir(), "narrow-agent-err-"));
	const badBin = join(binDir, "bad-agent");
	writeFileSync(
		badBin,
		"#!/bin/sh\necho 'unknown flag --bad' >&2\nexit 2\n",
		"utf8",
	);
	chmodSync(badBin, EXECUTABLE_MODE);
	const sessionDir = mkdtempSync(join(tmpdir(), "narrow-agent-miss-"));
	const missingErr = await spawnFailOf(sessionDir, "/nonexistent/probe-agent");
	const stderrErr = await spawnFailOf(sessionDir, badBin);

	assert.deepEqual(
		[
			missingErr.onCause({
				present: (err: Error): string => err.message,
				absent: (): string => "",
			}),
			stderrErr,
		],
		[
			"spawn /nonexistent/probe-agent ENOENT",
			NotStarted.fromCause(new Error("unknown flag --bad")),
		],
	);
});
