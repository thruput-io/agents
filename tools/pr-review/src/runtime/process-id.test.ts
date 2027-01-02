import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { test as it, mock } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../domain/directory-path.ts";
import { ProcessId } from "./process-id.ts";

const SAMPLE_PID = 987_654;

const makePid = (rawPid: number): ProcessId => {
	const dir = mkdtempSync(join(tmpdir(), "unit-process-id-"));
	const file = join(dir, "pid");
	writeFileSync(file, `${rawPid}\n`, "utf8");
	return Effect.runSync(
		ProcessId.read(Effect.runSync(DirectoryPath.from(file))),
	);
};

class CodedError extends Error {
	readonly code: string;

	constructor(code: string) {
		super(code);
		this.code = code;
	}
}

it("terminateTree signals the negative process group with SIGTERM without spawning ps", async () => {
	const calls: Array<readonly [number, string | number | undefined]> = [];
	const stub = mock.method(
		process,
		"kill",
		(target: number, signal?: string | number): true => {
			calls.push([target, signal]);
			return true;
		},
	);
	try {
		const pid = makePid(SAMPLE_PID);
		const result = await Effect.runPromise(pid.terminateTree());

		assert.deepEqual([result, calls], [pid, [[-SAMPLE_PID, "SIGTERM"]]]);
	} finally {
		stub.mock.restore();
	}
});

it("terminateTree succeeds when process group already exited with ESRCH", async () => {
	const stub = mock.method(process, "kill", (): never => {
		throw new CodedError("ESRCH");
	});
	try {
		const pid = makePid(SAMPLE_PID);
		const result = await Effect.runPromise(pid.terminateTree());

		assert.equal(result, pid);
	} finally {
		stub.mock.restore();
	}
});

it("terminateTree fails when process.kill throws a non-ESRCH error", async () => {
	const stub = mock.method(process, "kill", (): never => {
		throw new CodedError("EPERM");
	});
	try {
		const pid = makePid(SAMPLE_PID);
		const err = await Effect.runPromise(Effect.flip(pid.terminateTree()));

		assert.equal(String(err.cause), "Error: EPERM");
	} finally {
		stub.mock.restore();
	}
});
