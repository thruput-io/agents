import assert from "node:assert/strict";
import { ChildProcess } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Duration, Effect } from "effect";
import { DirectoryPath } from "../domain/directory-path.ts";
import { DomainModel } from "../domain/domain-model.ts";
import { DomainPermissions } from "../domain/domain-permissions.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import { LaunchPlan } from "./launch-plan.ts";
import { LaunchSession } from "./launch-session.ts";
import { ProbeWatchdog } from "./probe-watchdog.ts";
import { ProcessControl } from "./process-control.ts";
import { ProcessId } from "./process-id.ts";
import { SpawnTemplate } from "./spawn-template.ts";

const MAX_SECONDS = 300;
const STARTUP_MS = 10;
const STALE_OFFSET_MS = 60_000;
const SAMPLE_PID = 5150;
const TIMEOUTS = Object.freeze({
	ackTimeoutMs: 5000,
	execTimeoutMs: 10_000,
});
const IDLE = Object.freeze(["Contracts", [], []]);

const dirOf = (raw: string): DirectoryPath =>
	Effect.runSync(DirectoryPath.from(raw));

const ageFile = (filePath: string): void => {
	const old = new Date(Date.now() - STALE_OFFSET_MS);
	utimesSync(filePath, old, old);
};

const WATCHDOG_TEMPLATE = SpawnTemplate.from({
	template: ["agent", "--model", "<model>"],
	models: { fast: "sonnet", reasoning: "opus" },
	permissions: { "review-tool": [], "repo-read": [], web: [] },
});

const stageProbe = (sessionDir: DirectoryPath): LaunchPlan => {
	const session = Effect.runSync(
		LaunchSession.create(
			sessionDir,
			dirOf("/dist/probe.mjs"),
			Duration.seconds(MAX_SECONDS),
		),
	);
	return Effect.runSync(
		LaunchPlan.planner(session, WATCHDOG_TEMPLATE)
			.plan(
				"Contracts",
				DomainPermissions.of(["review-tool"]),
				DomainModel.from("fast"),
			)
			.pipe(Effect.tap((plan) => plan.stage())),
	);
};

const instantChild = (): ChildProcess => {
	const child = new ChildProcess();
	Object.defineProperties(child, {
		pid: { value: SAMPLE_PID, configurable: true },
		exitCode: { value: 0, configurable: true },
	});
	queueMicrotask(() => {
		child.emit("spawn");
	});
	return child;
};

const recordingControl = (
	launched: LaunchPlan[],
	killed: ProcessId[],
): ProcessControl =>
	ProcessControl.over(
		{
			launch: (plan: LaunchPlan): Effect.Effect<ChildProcess, Error> => {
				launched.push(plan);
				return Effect.succeed(instantChild());
			},
		},
		{
			terminate: (pid: ProcessId): Effect.Effect<ProcessId, Error> => {
				killed.push(pid);
				return Effect.succeed(pid);
			},
		},
		Duration.millis(STARTUP_MS),
	);

const reconcileContracts = async (
	sessionDir: DirectoryPath,
): Promise<readonly [ProbeId, readonly LaunchPlan[], readonly ProcessId[]]> => {
	const launched: LaunchPlan[] = [];
	const killed: ProcessId[] = [];
	const watchdog = ProbeWatchdog.create(recordingControl(launched, killed));
	const probe = await Effect.runPromise(
		watchdog.reconcile(sessionDir, "Contracts", TIMEOUTS),
	);
	return [probe, launched, killed];
};

it("acknowledge writes empty acked marker and tolerates missing probe directory", () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-wd-ack-"));
	mkdirSync(join(rawDir, "Contracts"), { recursive: true });
	const sessionDir = dirOf(rawDir);
	const ok = Effect.runSync(
		ProbeWatchdog.acknowledge(sessionDir.child("Contracts"), "Contracts"),
	);
	const missing = Effect.runSync(
		ProbeWatchdog.acknowledge(sessionDir.child("Purpose"), "Purpose"),
	);

	assert.deepEqual(
		[ok, missing, readFileSync(join(rawDir, "Contracts", "acked"), "utf8")],
		["Contracts", "Purpose", ""],
	);
});

it("reconcile leaves absent, fresh-pid, and fresh-acked probes running without respawning", async () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-wd-fresh-"));
	const sessionDir = dirOf(rawDir);
	stageProbe(sessionDir);
	const first = await reconcileContracts(sessionDir);
	writeFileSync(join(rawDir, "Contracts", "pid"), "4001", "utf8");
	const second = await reconcileContracts(sessionDir);
	ageFile(join(rawDir, "Contracts", "pid"));
	writeFileSync(join(rawDir, "Contracts", "acked"), "", "utf8");
	const third = await reconcileContracts(sessionDir);

	assert.deepEqual([first, second, third], [IDLE, IDLE, IDLE]);
});

it("reconcile stops and relaunches when unacked pid exceeds ackTimeoutMs", async () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-wd-ack-to-"));
	const sessionDir = dirOf(rawDir);
	const plan = stageProbe(sessionDir);
	const pidFile = join(rawDir, "Contracts", "pid");
	writeFileSync(pidFile, "4002", "utf8");
	ageFile(pidFile);
	const expectedPid = Effect.runSync(ProcessId.read(dirOf(pidFile)));
	const outcome = await reconcileContracts(sessionDir);

	assert.deepEqual(outcome, ["Contracts", [plan], [expectedPid]]);
});

it("reconcile stops, clears acked, and relaunches when acked exceeds execTimeoutMs", async () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-wd-exec-to-"));
	const sessionDir = dirOf(rawDir);
	const plan = stageProbe(sessionDir);
	const pidFile = join(rawDir, "Contracts", "pid");
	const ackFile = join(rawDir, "Contracts", "acked");
	writeFileSync(pidFile, "4003", "utf8");
	writeFileSync(ackFile, "", "utf8");
	ageFile(ackFile);
	const expectedPid = Effect.runSync(ProcessId.read(dirOf(pidFile)));

	assert.deepEqual(
		[await reconcileContracts(sessionDir), existsSync(ackFile)],
		[["Contracts", [plan], [expectedPid]], false],
	);
});

it("reconcile tolerates missing plan.yaml and respawn launch failures", async () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-wd-fail-"));
	const sessionDir = dirOf(rawDir);
	const plan = stageProbe(sessionDir);
	writeFileSync(join(rawDir, "Contracts", "pid"), "4004", "utf8");
	ageFile(join(rawDir, "Contracts", "pid"));
	const failing = ProcessControl.over(
		{ launch: () => Effect.fail(new Error("boom")) },
		{ terminate: (pid: ProcessId) => Effect.succeed(pid) },
		Duration.millis(STARTUP_MS),
	);
	const watchdog = ProbeWatchdog.create(failing);
	const withFail = await Effect.runPromise(
		watchdog.reconcile(sessionDir, "Contracts", TIMEOUTS),
	);
	const noPlan = await Effect.runPromise(
		watchdog.reconcile(sessionDir, "Purpose", TIMEOUTS),
	);

	assert.deepEqual(
		[withFail, noPlan, plan.pidFile()],
		["Contracts", "Purpose", dirOf(join(rawDir, "Contracts", "pid"))],
	);
});
