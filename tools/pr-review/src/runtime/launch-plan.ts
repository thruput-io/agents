import { Buffer } from "node:buffer";
import { join } from "node:path";
import type { DomainModel } from "../domain/domain-model.ts";
import type { DomainPermissions } from "../domain/domain-permissions.ts";
import type { SpawnTemplate } from "../domain/spawn-template.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";

interface LaunchPlan {
	readonly bin: string;
	readonly args: readonly string[];
	readonly envEntries: readonly (readonly [string, string])[];
	readonly prompt: string;
	readonly promptFile: string;
	readonly probeDir: string;
	readonly isolatedDir: string;
	readonly pidFile: string;
	readonly logFile: string;
	readonly errFile: string;
}

interface PlanContext {
	readonly sessionDir: string;
	readonly maxTimeSeconds: number;
	readonly probeBin: string;
}

const expand = (
	value: string,
	replacements: readonly (readonly [string, string])[],
): string => {
	let result = value;
	for (const [token, target] of replacements) {
		result = result.replaceAll(token, target);
	}
	return result;
};

const expandArgs = (
	template: readonly string[],
	permissionArgs: readonly string[],
	replacements: readonly (readonly [string, string])[],
): readonly string[] =>
	template.flatMap((item: string): readonly string[] => {
		if (item === "<permission>") {
			return permissionArgs.map((part: string) => expand(part, replacements));
		}
		return [expand(item, replacements)];
	});

const expandEnv = (
	env: Readonly<Record<string, string>>,
	replacements: readonly (readonly [string, string])[],
): readonly (readonly [string, string])[] =>
	Object.entries(env).map(
		([key, val]: readonly [string, string]): readonly [string, string] => [
			key,
			expand(val, replacements),
		],
	);

const buildPlan = (
	[probe, permissions, model]: readonly [
		ProbeId,
		DomainPermissions,
		DomainModel,
	],
	spawn: SpawnTemplate,
	ctx: PlanContext,
): LaunchPlan => {
	const handle = Buffer.from(`${probe}\n${ctx.sessionDir}`).toString(
		"base64url",
	);
	const probeDir = join(ctx.sessionDir, probe);
	const isolatedDir = join(probeDir, "isolated");
	const permissionArgs = spawn.permissionsFor(permissions);
	const replacements: readonly (readonly [string, string])[] = [
		["<model>", spawn.modelFor(model)],
		["<permission>", permissionArgs.join(",")],
		["<max-time>", String(ctx.maxTimeSeconds)],
		["<probe-bin>", ctx.probeBin],
		["<isolated-dir>", isolatedDir],
		["<repo-dir>", join(ctx.sessionDir, "repo")],
		["<probe-dir>", probeDir],
	];
	return {
		bin: spawn.bin(),
		args: expandArgs(spawn.argsTemplate(), permissionArgs, replacements),
		envEntries: expandEnv(spawn.env(), replacements),
		prompt: `Run node ${ctx.probeBin} instructions ${handle} and follow every instruction it returns.`,
		promptFile: join(probeDir, "prompt.txt"),
		probeDir,
		isolatedDir,
		pidFile: join(probeDir, "pid"),
		logFile: join(probeDir, "agent.log"),
		errFile: join(probeDir, "agent.err"),
	};
};

export type { LaunchPlan };
export { buildPlan };
