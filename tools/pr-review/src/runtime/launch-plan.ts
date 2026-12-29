import { Buffer } from "node:buffer";
import type { DirectoryPath } from "../domain/directory-path.ts";
import type { DomainModel } from "../domain/domain-model.ts";
import type { DomainPermissions } from "../domain/domain-permissions.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import type { SpawnTemplate } from "./spawn-template.ts";

interface LaunchPlan {
	readonly bin: string;
	readonly args: readonly string[];
	readonly envEntries: readonly (readonly [string, string])[];
	readonly prompt: string;
	readonly promptFile: DirectoryPath;
	readonly cwd: DirectoryPath;
	readonly probeDir: DirectoryPath;
	readonly isolatedDir: DirectoryPath;
	readonly pidFile: DirectoryPath;
	readonly logFile: DirectoryPath;
	readonly errFile: DirectoryPath;
}

interface PlanContext {
	readonly sessionDir: DirectoryPath;
	readonly maxTimeSeconds: number;
	readonly probeBin: DirectoryPath;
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

const replacementsFor = (
	[model, permissionArgs]: readonly [string, readonly string[]],
	[probeDir, isolatedDir, repoDir]: readonly [
		DirectoryPath,
		DirectoryPath,
		DirectoryPath,
	],
	ctx: PlanContext,
): readonly (readonly [string, string])[] => [
	["<model>", model],
	["<permission>", permissionArgs.join(",")],
	["<max-time>", String(ctx.maxTimeSeconds)],
	ctx.probeBin.format((bin) => ["<probe-bin>", bin] as const),
	isolatedDir.format((dir) => ["<isolated-dir>", dir] as const),
	repoDir.format((dir) => ["<repo-dir>", dir] as const),
	probeDir.format((dir) => ["<probe-dir>", dir] as const),
];

const buildPlan = (
	[probe, permissions, model]: readonly [
		ProbeId,
		DomainPermissions,
		DomainModel,
	],
	spawn: SpawnTemplate,
	ctx: PlanContext,
): LaunchPlan => {
	const handle = ctx.sessionDir.format((dir) =>
		Buffer.from(`${probe}\n${dir}`).toString("base64url"),
	);
	const probeDir = ctx.sessionDir.child(probe);
	const isolatedDir = probeDir.child("isolated");
	const repoDir = ctx.sessionDir.child("repo");
	const permissionArgs = spawn.permissionsFor(permissions);
	const replacements = replacementsFor(
		[spawn.modelFor(model), permissionArgs],
		[probeDir, isolatedDir, repoDir],
		ctx,
	);
	return {
		bin: spawn.bin(),
		args: expandArgs(spawn.argsTemplate(), permissionArgs, replacements),
		envEntries: [
			...expandEnv(spawn.env(), replacements),
			["REVIEW_PROBE", handle],
		],
		prompt: ctx.probeBin.format(
			(bin) =>
				`Run node ${bin} instructions and follow every instruction it returns.`,
		),
		promptFile: probeDir.child("prompt.txt"),
		cwd: permissions.selectDir(probeDir, repoDir),
		probeDir,
		isolatedDir,
		pidFile: probeDir.child("pid"),
		logFile: probeDir.child("agent.log"),
		errFile: probeDir.child("agent.err"),
	};
};

export type { LaunchPlan };
export { buildPlan };
