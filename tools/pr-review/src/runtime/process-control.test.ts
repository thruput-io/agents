import assert from "node:assert/strict";
import { ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect, Duration as EffectDuration } from "effect";
import { DirectoryPath } from "../domain/directory-path.ts";
import { DomainModel } from "../domain/domain-model.ts";
import { DomainPermissions } from "../domain/domain-permissions.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import { LaunchPlan } from "./launch-plan.ts";
import { LaunchSession } from "./launch-session.ts";
import { ProcessControl } from "./process-control.ts";
import { ProcessId } from "./process-id.ts";
import { SpawnTemplate } from "./spawn-template.ts";

const STARTUP_MS = 20;
const MAX_SECONDS = 300;
const SAMPLE_PID = 4321;

const dirOf = (raw: string): DirectoryPath =>
	Effect.runSync(DirectoryPath.from(raw));

const noop = (): object => Object.freeze({});

const makePlan = (rawDir: string): LaunchPlan => {
	const session = Effect.runSync(
		LaunchSession.create(
			dirOf(rawDir),
			dirOf("/dist/probe.mjs"),
			EffectDuration.seconds(MAX_SECONDS),
		),
	);
	return Effect.runSync(
		LaunchPlan.planner(
			session,
			SpawnTemplate.from({
				template: ["agent"],
				models: { fast: "sonnet", reasoning: "opus" },
				permissions: { "review-tool": [], "repo-read": [], web: [] },
			}),
		)
			.plan(
				"Contracts",
				DomainPermissions.of(["review-tool"]),
				DomainModel.from("fast"),
			)
			.pipe(Effect.tap((plan) => plan.stage())),
	);
};

const runningChild = (pid: number, onUnref: () => void): ChildProcess =>
	Object.defineProperties(new ChildProcess(), {
		pid: { value: pid, configurable: true },
		unref: {
			value: (): void => {
				onUnref();
			},
			configurable: true,
		},
	});

const exitedChild = (pid: number, exitCode: number): ChildProcess =>
	Object.defineProperty(runningChild(pid, noop), "exitCode", {
		value: exitCode,
		configurable: true,
	});

const noopKiller = {
	terminate: (pid: ProcessId): Effect.Effect<ProcessId, Error> =>
		Effect.succeed(pid),
};

const controlFor = (child: ChildProcess): ProcessControl =>
	ProcessControl.over(
		{ launch: () => Effect.succeed(child) },
		noopKiller,
		EffectDuration.millis(STARTUP_MS),
	);

const runExitEvent = (plan: LaunchPlan, code: number): Promise<string> => {
	const child = runningChild(SAMPLE_PID, noop);
	const outcome = Effect.runPromise(
		Effect.match(controlFor(child).launch(plan, "Contracts"), {
			onFailure: (err: Error): string => err.message,
			onSuccess: (probe: ProbeId): string => probe,
		}),
	);
	child.emit("spawn");
	child.emit("exit", code);
	return outcome;
};

it("launch writes pid on spawn, unrefs after startup window, and resolves ProbeId", async () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-pc-ok-"));
	const plan = makePlan(rawDir);
	const events: string[] = [];
	const child = runningChild(SAMPLE_PID, () => {
		events.push("unref");
	});
	const pending = Effect.runPromise(
		controlFor(child).launch(plan, "Contracts"),
	);
	child.emit("spawn");

	assert.deepEqual(
		[
			await pending,
			readFileSync(join(rawDir, "Contracts", "pid"), "utf8"),
			events,
		],
		["Contracts", "4321", ["unref"]],
	);
});

it("launch resolves on immediate clean exit 0 and fails with exit code on immediate non-zero exit", async () => {
	const okPlan = makePlan(mkdtempSync(join(tmpdir(), "unit-pc-zero-")));
	const failPlan = makePlan(mkdtempSync(join(tmpdir(), "unit-pc-code-")));
	const okChild = exitedChild(SAMPLE_PID, 0);
	const failChild = exitedChild(SAMPLE_PID, 2);
	const okRun = Effect.runPromise(
		controlFor(okChild).launch(okPlan, "Contracts"),
	);
	const failRun = Effect.runPromise(
		Effect.flip(controlFor(failChild).launch(failPlan, "Contracts")),
	);
	okChild.emit("spawn");
	failChild.emit("spawn");

	assert.deepEqual(
		[await okRun, (await failRun).message],
		["Contracts", "exited with code 2"],
	);
});

it("launch reads stderr text on non-zero exit event and resolves on clean exit event", async () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-pc-exit-"));
	const plan = makePlan(rawDir);
	writeFileSync(join(rawDir, "Contracts", "agent.err"), "bad flag\n", "utf8");
	const results = await Promise.all([
		runExitEvent(plan, 1),
		runExitEvent(plan, 0),
	]);

	assert.deepEqual(results, ["bad flag", "Contracts"]);
});

it("launch fails on child error event and on launcher failure", async () => {
	const plan = makePlan(mkdtempSync(join(tmpdir(), "unit-pc-err-")));
	const child = runningChild(SAMPLE_PID, noop);
	const errRun = Effect.runPromise(
		Effect.flip(controlFor(child).launch(plan, "Contracts")),
	);
	child.emit("error", new Error("spawn ENOENT"));
	const failing = ProcessControl.over(
		{ launch: () => Effect.fail(new Error("spawn failed")) },
		noopKiller,
		EffectDuration.millis(STARTUP_MS),
	);
	const launchFail = await Effect.runPromise(
		Effect.flip(failing.launch(plan, "Contracts")),
	);

	assert.deepEqual(
		[(await errRun).message, launchFail.message],
		["spawn ENOENT", "spawn failed"],
	);
});

it("stop reads valid ProcessId, invokes killer, unlinks pid file, and tolerates missing/invalid pids", async () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-pc-stop-"));
	const validPid = join(rawDir, "valid.pid");
	writeFileSync(validPid, "4321\n", "utf8");
	writeFileSync(join(rawDir, "bad.pid"), "not-a-pid", "utf8");
	const expectedPid = Effect.runSync(ProcessId.read(dirOf(validPid)));
	const killed: ProcessId[] = [];
	const control = ProcessControl.over(
		{ launch: () => Effect.fail(new Error("unused")) },
		{
			terminate: (pid: ProcessId): Effect.Effect<ProcessId, Error> => {
				killed.push(pid);
				return Effect.fail(new Error("already dead"));
			},
		},
		EffectDuration.millis(STARTUP_MS),
	);
	const outcomes = await Promise.all([
		Effect.runPromise(control.stop(dirOf(validPid), "Contracts")),
		Effect.runPromise(control.stop(dirOf(join(rawDir, "bad.pid")), "Reuse")),
		Effect.runPromise(control.stop(dirOf(join(rawDir, "no.pid")), "Purpose")),
	]);

	assert.deepEqual(
		[outcomes, killed, existsSync(validPid)],
		[["Contracts", "Reuse", "Purpose"], [expectedPid], false],
	);
});
