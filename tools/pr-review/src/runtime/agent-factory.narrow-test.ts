import assert from "node:assert/strict";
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
import { DomainModel } from "../domain/domain-model.ts";
import { DomainPermissions } from "../domain/domain-permissions.ts";
import type { NotStarted } from "../domain/errors.ts";
import { ModelMapping } from "../domain/model-mapping.ts";
import { PermissionMapping } from "../domain/permission-mapping.ts";
import { SpawnTemplate } from "../domain/spawn-template.ts";
import { AgentFactory } from "./agent-factory.ts";

const EXECUTABLE_MODE = 0o755;
const DECIMAL_RADIX = 10;
const MAX_TIME = 300;
const WAIT_MS = 150;

const pause = (ms: number): Promise<void> =>
	new Promise<void>((done) => {
		setTimeout(done, ms);
	});

const makeStubBin = (dir: string, name: string): string => {
	const file = join(dir, name);
	writeFileSync(
		file,
		`#!/bin/sh\ncat > "$PWD/received.txt"\nprintf '%s:%s' "$customFlag" "$(command -v sh)" > "$PWD/env.txt"\nsleep 30\n`,
		"utf8",
	);
	chmodSync(file, EXECUTABLE_MODE);
	return file;
};

const templateFor = (bin: string): SpawnTemplate =>
	SpawnTemplate.of(
		[bin, ["<model>", "<max-time>", "<permission>"], { customFlag: "yes" }],
		ModelMapping.of("sonnet", "opus"),
		PermissionMapping.of({
			reviewTool: ["<probe-bin>"],
			repoRead: [],
			web: [],
		}),
	);

const readProbeOutputs = async (
	sessionDir: string,
): Promise<readonly [boolean, boolean, boolean]> => {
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
	return [
		pid > 0,
		received.includes("instructions"),
		envSeen.startsWith("yes:/"),
	];
};

it("spawns a detached probe process with tinyexec, writes PID, and kills process tree with tree-kill", async () => {
	const binDir = mkdtempSync(join(tmpdir(), "narrow-agent-bin-"));
	const sessionDir = mkdtempSync(join(tmpdir(), "narrow-agent-sess-"));
	const agents = AgentFactory.create(
		sessionDir,
		templateFor(makeStubBin(binDir, "stub-agent")),
		MAX_TIME,
	);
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
		AgentFactory.subAgent("Purpose", sessionDir).terminate(),
	);
	const pidLeft = existsSync(join(sessionDir, "Contracts", "pid"));
	assert.deepEqual(
		[outputs, stopped, missing, pidLeft],
		[[true, true, true], "Contracts", "Purpose", false],
	);
});

const spawnFailOf = (sessionDir: string, bin: string): Promise<NotStarted> =>
	Effect.runPromise(
		Effect.flip(
			AgentFactory.create(sessionDir, templateFor(bin), MAX_TIME).spawn(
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
			missingErr.match({ notStarted: (): string => "notStarted" }),
			missingErr.details().includes("ENOENT"),
			stderrErr.match({ notStarted: (): string => "notStarted" }),
			stderrErr.details(),
		],
		["notStarted", true, "notStarted", "unknown flag --bad"],
	);
});
