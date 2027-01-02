import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect, Duration as EffectDuration } from "effect";
import { parse } from "yaml";
import { DirectoryPath } from "../domain/directory-path.ts";
import { DomainModel } from "../domain/domain-model.ts";
import { DomainPermissions } from "../domain/domain-permissions.ts";
import { LaunchPlan } from "./launch-plan.ts";
import { LaunchSession } from "./launch-session.ts";
import { SpawnTemplate } from "./spawn-template.ts";

const MAX_SECONDS = 300;
const EXPECTED_PROMPT =
	"Run node /dist/probe.mjs instructions and follow every instruction it returns.";

const dirOf = (raw: string): DirectoryPath =>
	Effect.runSync(DirectoryPath.from(raw));

const PROBE_BIN = dirOf("/dist/probe.mjs");
const MAX_LIMIT = EffectDuration.seconds(MAX_SECONDS);

const PLAN_TAIL = "prompt: p\nprobeDir: /a\ncwd: /b\n";
const PLAN_HEAD = "bin: a\nargs: []\nenv: {}\nprompt: p\n";

const invalidPlanCases: readonly (readonly [string, string])[] = [
	["bad.yaml", "bin: [unterminated\n"],
	["empty.yaml", `bin: ''\nargs: []\nenv: {}\n${PLAN_TAIL}`],
	["bin.yaml", `bin: 123\nargs: []\nenv: {}\n${PLAN_TAIL}`],
	["args.yaml", `bin: a\nargs: 42\nenv: {}\n${PLAN_TAIL}`],
	["arg.yaml", `bin: a\nargs: [1]\nenv: {}\n${PLAN_TAIL}`],
	["env.yaml", `bin: a\nargs: []\nenv: 42\n${PLAN_TAIL}`],
	["pair.yaml", `bin: a\nargs: []\nenv: {k: 1}\n${PLAN_TAIL}`],
	["rel.yaml", `${PLAN_HEAD}probeDir: rel\ncwd: /b\n`],
	["cwd.yaml", `${PLAN_HEAD}probeDir: /a\ncwd: 9\n`],
];

const SAMPLE_TEMPLATE = SpawnTemplate.from({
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

const createSession = (): readonly [string, LaunchSession] => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-launch-plan-"));
	return [
		rawDir,
		Effect.runSync(LaunchSession.create(dirOf(rawDir), PROBE_BIN, MAX_LIMIT)),
	];
};

const REASONING_ARGS = [
	"--model",
	"opus",
	"--timeout",
	"300",
	"--tools=Bash(node /dist/probe.mjs *),Read,Grep,WebSearch",
	"Bash(node /dist/probe.mjs *)",
	"Read",
	"Grep",
	"WebSearch",
];

const expectedFastYaml = (rawDir: string): object => {
	const probeDir = join(rawDir, "Contracts");
	const handle = Buffer.from(`Contracts\n${rawDir}`).toString("base64url");
	return {
		bin: "agent",
		args: [
			"--model",
			"sonnet",
			"--timeout",
			"300",
			"--tools=Bash(node /dist/probe.mjs *)",
			"Bash(node /dist/probe.mjs *)",
		],
		env: Object.fromEntries([
			["isolated", join(probeDir, "isolated")],
			["repo", join(rawDir, "repo")],
			["dir", probeDir],
			["REVIEW_PROBE", handle],
		]),
		prompt: EXPECTED_PROMPT,
		probeDir,
		cwd: probeDir,
	};
};

const fastPlan = (session: LaunchSession): LaunchPlan =>
	Effect.runSync(
		LaunchPlan.planner(session, SAMPLE_TEMPLATE).plan(
			"Contracts",
			DomainPermissions.of(["review-tool"]),
			DomainModel.from("fast"),
		),
	);

it("expands placeholders and stages exact plan.yaml and prompt.txt for fast probes", () => {
	const [rawDir, session] = createSession();
	const plan = fastPlan(session);
	const planFile = Effect.runSync(plan.stage());
	const probeDir = join(rawDir, "Contracts");

	assert.deepEqual(
		[
			planFile,
			plan.pidFile(),
			plan.errFile(),
			readFileSync(join(probeDir, "prompt.txt"), "utf8"),
			parse(readFileSync(join(probeDir, "plan.yaml"), "utf8")),
		],
		[
			dirOf(join(probeDir, "plan.yaml")),
			dirOf(join(probeDir, "pid")),
			dirOf(join(probeDir, "agent.err")),
			EXPECTED_PROMPT,
			expectedFastYaml(rawDir),
		],
	);
});

it("splices multi-permission fragments and selects repo cwd for reasoning probes", () => {
	const [rawDir, session] = createSession();
	const plan = Effect.runSync(
		LaunchPlan.planner(session, SAMPLE_TEMPLATE).plan(
			"Reuse",
			DomainPermissions.of(["review-tool", "repo-read", "web"]),
			DomainModel.from("reasoning"),
		),
	);
	Effect.runSync(plan.stage());
	const stored = parse(
		readFileSync(join(rawDir, "Reuse", "plan.yaml"), "utf8"),
	);

	assert.deepEqual(
		[stored.cwd, stored.args],
		[join(rawDir, "repo"), REASONING_ARGS],
	);
});

it("round-trips a staged LaunchPlan through LaunchPlan.read with exact equality", () => {
	const [, session] = createSession();
	const original = fastPlan(session);
	const reloaded = Effect.runSync(
		LaunchPlan.read(Effect.runSync(original.stage())),
	);

	assert.deepEqual(reloaded, original);
});

it("LaunchSession.create rejects zero, negative, and infinite maxTime durations", () => {
	const [, session] = createSession();
	const probeDir = session.childDir("Contracts");
	const messages = [
		EffectDuration.zero,
		EffectDuration.seconds(-1),
		EffectDuration.infinity,
	].map(
		(limit) =>
			Effect.runSync(
				Effect.flip(LaunchSession.create(probeDir, probeDir, limit)),
			).message,
	);
	const expected = "maxTime must be positive";

	assert.deepEqual(messages, [expected, expected, expected]);
});

it("LaunchPlan.read rejects malformed, invalid-args, invalid-env, and relative-path YAML", () => {
	const rawDir = mkdtempSync(join(tmpdir(), "unit-launch-bad-"));
	const messages = invalidPlanCases.map((entry) => {
		const [name, content] = entry;
		const full = join(rawDir, name);
		writeFileSync(full, content, "utf8");
		return Effect.runSync(Effect.flip(LaunchPlan.read(dirOf(full)))).message;
	});

	assert.deepEqual(
		messages,
		new Array(invalidPlanCases.length).fill("invalid launch plan"),
	);
});
