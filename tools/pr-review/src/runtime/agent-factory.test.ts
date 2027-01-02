import assert from "node:assert/strict";
import { ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { URL } from "node:url";
import { Duration, Effect } from "effect";
import { DirectoryPath } from "../domain/directory-path.ts";
import { DomainModel } from "../domain/domain-model.ts";
import { DomainPermissions } from "../domain/domain-permissions.ts";
import { NotStarted } from "../domain/errors.ts";
import { AgentFactory } from "./agent-factory.ts";
import { LaunchPlan } from "./launch-plan.ts";
import { LaunchSession } from "./launch-session.ts";
import { ProcessControl } from "./process-control.ts";
import { ProcessId } from "./process-id.ts";
import { type SpawnInput, SpawnTemplate } from "./spawn-template.ts";

const MAX_TIME = 300;
const STARTUP_MS = 10;
const FAKE_PID = 6100;

const spawnSpec: SpawnInput = Object.freeze({
	template: ["agent", "--model", "<model>", "<permission>"],
	env: { isolated: "<isolated-dir>" },
	models: { fast: "sonnet", reasoning: "opus" },
	permissions: {
		"review-tool": ["Bash(node <probe-bin> *)"],
		"repo-read": ["Read"],
		web: ["WebSearch"],
	},
});

const pathFrom = (raw: string): DirectoryPath =>
	Effect.runSync(DirectoryPath.from(raw));

const spawnSession = (rawDir: string): LaunchSession =>
	Effect.runSync(
		LaunchSession.create(
			pathFrom(rawDir),
			pathFrom("/dist/probe.mjs"),
			Duration.seconds(MAX_TIME),
		),
	);

const completedChild = (): ChildProcess => {
	const proc = new ChildProcess();
	Object.defineProperties(proc, {
		pid: { value: FAKE_PID, configurable: true },
		exitCode: { value: 0, configurable: true },
	});
	queueMicrotask(() => {
		proc.emit("spawn");
	});
	return proc;
};

const makeSpyControl = (
	seenPlans: LaunchPlan[],
	stoppedPids: ProcessId[],
): ProcessControl =>
	ProcessControl.over(
		{
			launch: (plan: LaunchPlan): Effect.Effect<ChildProcess, Error> =>
				Effect.sync(() => {
					seenPlans.push(plan);
					Effect.runSync(plan.stage());
					return completedChild();
				}),
		},
		{
			terminate: (pid: ProcessId): Effect.Effect<ProcessId, Error> =>
				Effect.sync(() => {
					stoppedPids.push(pid);
					return pid;
				}),
		},
		Duration.millis(STARTUP_MS),
	);

const fastPermissions = (): DomainPermissions =>
	DomainPermissions.of(["review-tool"]);

const contractsPlan = (
	session: LaunchSession,
	template: SpawnTemplate,
): LaunchPlan =>
	Effect.runSync(
		LaunchPlan.planner(session, template).plan(
			"Contracts",
			fastPermissions(),
			DomainModel.from("fast"),
		),
	);

it("spawn launches planned probe and returns SubAgent that acknowledges and terminates", async () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-af-spawn-"));
	const session = spawnSession(rawDir);
	const template = SpawnTemplate.from(spawnSpec);
	const seenPlans: LaunchPlan[] = [];
	const stoppedPids: ProcessId[] = [];
	const sub = await Effect.runPromise(
		AgentFactory.over(
			session,
			template,
			makeSpyControl(seenPlans, stoppedPids),
		).spawn("Contracts", fastPermissions(), DomainModel.from("fast")),
	);
	const pidFile = join(rawDir, "Contracts", "pid");
	const expectedPid = Effect.runSync(ProcessId.read(pathFrom(pidFile)));
	await Effect.runPromise(sub.acknowledge());

	assert.deepEqual(
		[
			seenPlans,
			await Effect.runPromise(sub.terminate()),
			stoppedPids,
			readFileSync(join(rawDir, "Contracts", "acked"), "utf8"),
			existsSync(pidFile),
		],
		[[contractsPlan(session, template)], "Contracts", [expectedPid], "", false],
	);
});

it("maps ProcessControl launch errors to NotStarted with details", async () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-af-err-"));
	const failing = ProcessControl.over(
		{ launch: () => Effect.fail(new Error("enoent: missing binary")) },
		{ terminate: (pid: ProcessId) => Effect.succeed(pid) },
		Duration.millis(STARTUP_MS),
	);
	const failure = await Effect.runPromise(
		Effect.flip(
			AgentFactory.over(
				spawnSession(rawDir),
				SpawnTemplate.from(spawnSpec),
				failing,
			).spawn(
				"Contracts",
				DomainPermissions.of(["review-tool"]),
				DomainModel.from("fast"),
			),
		),
	);

	assert.deepEqual(
		failure,
		NotStarted.fromCause(new Error("enoent: missing binary")),
	);
});

it("providerFor fails with NotStarted when probe binary path is relative or non-file URL", () => {
	const sessionDir = pathFrom("/work/s");
	const relativeFailure = Effect.runSync(
		Effect.flip(
			AgentFactory.providerFor(spawnSpec, "relative/probe.mjs")
				.forSession(sessionDir, MAX_TIME)
				.spawn(
					"Contracts",
					DomainPermissions.of(["review-tool"]),
					DomainModel.from("fast"),
				),
		),
	);
	const urlFailure = Effect.runSync(
		Effect.flip(
			AgentFactory.providerFor(spawnSpec, new URL("https://example.test/p.mjs"))
				.forSession(sessionDir, MAX_TIME)
				.spawn(
					"Contracts",
					DomainPermissions.of(["review-tool"]),
					DomainModel.from("fast"),
				),
		),
	);

	assert.deepEqual([relativeFailure, urlFailure], [NotStarted, NotStarted]);
});

it("subAgent acknowledges probe in its session directory", () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-af-sub-"));
	mkdirSync(join(rawDir, "Reuse"), { recursive: true });
	const sub = AgentFactory.subAgent("Reuse", pathFrom(rawDir));
	Effect.runSync(sub.acknowledge());

	assert.equal(readFileSync(join(rawDir, "Reuse", "acked"), "utf8"), "");
});
