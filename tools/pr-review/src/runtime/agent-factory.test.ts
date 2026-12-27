import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../domain/directory-path.ts";
import { DomainModel } from "../domain/domain-model.ts";
import { DomainPermissions } from "../domain/domain-permissions.ts";
import { NotStarted } from "../domain/errors.ts";
import type { Probe, SubAgent } from "../domain/index.ts";
import { AgentFactory } from "./agent-factory.ts";
import { SpawnTemplate } from "./spawn-template.ts";

type Runtime = Parameters<typeof AgentFactory.over>[1];
type LaunchPlan = Parameters<Runtime["launch"]>[0];

const MAX_TIME = 300;

const sampleSpawn = (): SpawnTemplate =>
	SpawnTemplate.from({
		template: [
			"agent",
			"--model",
			"<model>",
			"--timeout",
			"<max-time>",
			"--tools=<permission>",
			"<permission>",
		],
		env: { isolated: "<isolated-dir>", repo: "<repo-dir>", dir: "<probe-dir>" },
		models: { fast: "sonnet", reasoning: "opus" },
		permissions: {
			"review-tool": ["Bash(node <probe-bin> *)"],
			"repo-read": ["Read", "Grep"],
			web: ["WebSearch"],
		},
	});

const sessionDir = Effect.runSync(DirectoryPath.from("/work/s"));
const probeBin = Effect.runSync(DirectoryPath.from("/dist/probe.mjs"));
const noopStop: Runtime["stop"] = (_pidFile: DirectoryPath, id: Probe) =>
	Effect.succeed(id);

const capture = (
	probe: Probe,
	permissions: DomainPermissions,
	model: DomainModel,
): readonly [SubAgent, LaunchPlan | undefined] => {
	const seen: LaunchPlan[] = [];
	const agents = AgentFactory.over(sampleSpawn(), {
		sessionDir,
		maxTimeSeconds: MAX_TIME,
		probeBin,
		launch: (plan: LaunchPlan, id: Probe) =>
			Effect.sync((): Probe => {
				seen.push(plan);
				return id;
			}),
		stop: noopStop,
	});
	return [Effect.runSync(agents.spawn(probe, permissions, model)), seen[0]];
};

const fastArgs = [
	"--model",
	"sonnet",
	"--timeout",
	"300",
	"--tools=Bash(node /dist/probe.mjs *)",
	"Bash(node /dist/probe.mjs *)",
];

const expectedFastEnv = [
	["isolated", "/work/s/Contracts/isolated"],
	["repo", "/work/s/repo"],
	["dir", "/work/s/Contracts"],
	["REVIEW_PROBE", Buffer.from("Contracts\n/work/s").toString("base64url")],
];

it("expands <model>, <permission>, <max-time>, and path placeholders for fast probes", () => {
	const [sub, plan] = capture(
		"Contracts",
		DomainPermissions.of(["review-tool"]),
		DomainModel.from("fast"),
	);

	assert.deepEqual(
		[
			Effect.runSync(sub.terminate()),
			plan?.bin,
			plan?.cwd.format((raw) => raw),
			plan?.args,
			plan?.envEntries,
			plan?.prompt,
		],
		[
			"Contracts",
			"agent",
			"/work/s/Contracts",
			fastArgs,
			expectedFastEnv,
			"Run node /dist/probe.mjs instructions and follow every instruction it returns.",
		],
	);
});

it("splices multi-permission fragments for reasoning probes", () => {
	const [sub, plan] = capture(
		"Reuse",
		DomainPermissions.of(["review-tool", "repo-read", "web"]),
		DomainModel.from("reasoning"),
	);

	assert.deepEqual(
		[
			Effect.runSync(sub.terminate()),
			plan?.cwd.format((raw) => raw),
			plan?.args,
		],
		[
			"Reuse",
			"/work/s/repo",
			[
				"--model",
				"opus",
				"--timeout",
				"300",
				"--tools=Bash(node /dist/probe.mjs *),Read,Grep,WebSearch",
				"Bash(node /dist/probe.mjs *)",
				"Read",
				"Grep",
				"WebSearch",
			],
		],
	);
});

it("maps launch errors to NotStarted with details", () => {
	const failing = AgentFactory.over(sampleSpawn(), {
		sessionDir,
		maxTimeSeconds: MAX_TIME,
		probeBin,
		launch: () => Effect.fail(new Error("enoent: missing binary")),
		stop: noopStop,
	});
	const failure = Effect.runSync(
		Effect.flip(
			failing.spawn(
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

it("returned SubAgent.terminate delegates PID file path to stop", () => {
	const stopped: string[] = [];
	const record = (raw: string): void => {
		stopped.push(raw);
	};
	const agents = AgentFactory.over(sampleSpawn(), {
		sessionDir,
		maxTimeSeconds: MAX_TIME,
		probeBin,
		launch: (_plan: LaunchPlan, id: Probe) => Effect.succeed(id),
		stop: (pidFile: DirectoryPath, id: Probe) =>
			Effect.sync((): Probe => {
				pidFile.format(record);
				return id;
			}),
	});

	const sub = Effect.runSync(
		agents.spawn(
			"Contracts",
			DomainPermissions.of(["review-tool"]),
			DomainModel.from("fast"),
		),
	);
	const result = Effect.runSync(sub.terminate());

	assert.deepEqual([result, stopped], ["Contracts", ["/work/s/Contracts/pid"]]);
});
