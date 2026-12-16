import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DomainModel } from "../domain/domain-model.ts";
import { DomainPermissions } from "../domain/domain-permissions.ts";
import type { Probe, SubAgent } from "../domain/index.ts";
import { ModelMapping } from "../domain/model-mapping.ts";
import { PermissionMapping } from "../domain/permission-mapping.ts";
import { SpawnTemplate } from "../domain/spawn-template.ts";
import { AgentFactory } from "./agent-factory.ts";

type Runtime = Parameters<typeof AgentFactory.over>[1];
type LaunchPlan = Parameters<Runtime["launch"]>[0];

const MAX_TIME = 300;

const sampleSpawn = (): SpawnTemplate =>
	SpawnTemplate.of(
		[
			"agent",
			[
				"--model",
				"<model>",
				"--timeout",
				"<max-time>",
				"--tools=<permission>",
				"<permission>",
			],
			{ isolated: "<isolated-dir>", repo: "<repo-dir>", dir: "<probe-dir>" },
		],
		ModelMapping.of("sonnet", "opus"),
		PermissionMapping.of({
			reviewTool: ["Bash(node <probe-bin> *)"],
			repoRead: ["Read", "Grep"],
			web: ["WebSearch"],
		}),
	);

const noopStop: Runtime["stop"] = (_pidFile: string, id: Probe) =>
	Effect.succeed(id);

const capture = (
	probe: Probe,
	permissions: DomainPermissions,
	model: DomainModel,
): readonly [SubAgent, LaunchPlan | undefined] => {
	const seen: LaunchPlan[] = [];
	const agents = AgentFactory.over(sampleSpawn(), {
		sessionDir: "/work/s",
		maxTimeSeconds: MAX_TIME,
		probeBin: "/dist/probe.mjs",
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
			plan?.cwd,
			plan?.args,
			plan?.envEntries,
		],
		[
			"Contracts",
			"agent",
			"/work/s/Contracts",
			fastArgs,
			[
				["isolated", "/work/s/Contracts/isolated"],
				["repo", "/work/s/repo"],
				["dir", "/work/s/Contracts"],
			],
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
		[Effect.runSync(sub.terminate()), plan?.cwd, plan?.args],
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
		sessionDir: "/work/s",
		maxTimeSeconds: MAX_TIME,
		probeBin: "/dist/probe.mjs",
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
		[
			failure.match({ notStarted: (): string => "notStarted" }),
			failure.details(),
		],
		["notStarted", "enoent: missing binary"],
	);
});

it("returned SubAgent.terminate delegates PID file path to stop", () => {
	const stopped: string[] = [];
	const agents = AgentFactory.over(sampleSpawn(), {
		sessionDir: "/work/s",
		maxTimeSeconds: MAX_TIME,
		probeBin: "/dist/probe.mjs",
		launch: (_plan: LaunchPlan, id: Probe) => Effect.succeed(id),
		stop: (pidFile: string, id: Probe) =>
			Effect.sync((): Probe => {
				stopped.push(pidFile);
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
