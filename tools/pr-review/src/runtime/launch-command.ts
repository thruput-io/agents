import { Buffer } from "node:buffer";
import type { ChildProcess } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { Effect, Duration as EffectDuration } from "effect";
import type { Duration } from "effect/Duration";
import { x } from "tinyexec";
import { type Document, isMap, isScalar, isSeq } from "yaml";
import type { DirectoryPath } from "../domain/directory-path.ts";
import type { DomainModel } from "../domain/domain-model.ts";
import type { DomainPermissions } from "../domain/domain-permissions.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import type { SpawnTemplate } from "./spawn-template.ts";

interface CommandExpander {
	readonly expand: (
		probe: ProbeId,
		permissions: DomainPermissions,
		model: DomainModel,
	) => Effect.Effect<LaunchCommand, Error>;
}

interface TemplateExpander {
	readonly forTemplate: (template: SpawnTemplate) => CommandExpander;
}

class LaunchCommand {
	private readonly bin: string;
	private readonly args: readonly string[];
	private readonly env: Readonly<Record<string, string>>;

	private constructor(
		spec: Readonly<{
			bin: string;
			args: readonly string[];
			env: Readonly<Record<string, string>>;
		}>,
	) {
		this.bin = spec.bin;
		this.args = Object.freeze([...spec.args]);
		this.env = Object.freeze({ ...spec.env });
		Object.freeze(this);
	}

	private static readText(
		node: Parameters<typeof isScalar>[0],
	): Effect.Effect<string, Error> {
		if (isScalar(node) && typeof node.value === "string") {
			return Effect.succeed(node.value);
		}
		return Effect.fail(new Error("invalid launch plan"));
	}

	private static applyEntry(
		items: readonly string[],
		entry: readonly [string, DirectoryPath | string],
	): readonly string[] {
		const [token, val] = entry;
		if (typeof val === "string") {
			return items.map((item) => item.replaceAll(token, val));
		}
		return val.format((raw) =>
			items.map((item) => item.replaceAll(token, raw)),
		);
	}

	private static expandWith(
		template: SpawnTemplate,
		tokens: ReadonlyMap<string, DirectoryPath | string>,
		meta: Readonly<{ perms: readonly string[]; handle: string }>,
	): Effect.Effect<LaunchCommand, Error> {
		const bin = template.bin();
		if (bin.length === 0) {
			return Effect.fail(new Error("invalid launch plan"));
		}
		const replace = (xs: readonly string[]): readonly string[] =>
			[...tokens].reduce(LaunchCommand.applyEntry, xs);
		const permArgs = replace(meta.perms);
		const args = template.argsTemplate().flatMap((item) => {
			if (item === "<permission>") {
				return permArgs;
			}
			return replace([item]);
		});
		const pairs = Object.entries(template.env()).flatMap((entry) => {
			const [key, raw] = entry;
			return replace([raw]).map((val) => [key, val] as const);
		});
		const env = Object.fromEntries([...pairs, ["REVIEW_PROBE", meta.handle]]);
		return Effect.succeed(new LaunchCommand({ bin, args, env }));
	}

	private static commandExpander(
		sessionDir: DirectoryPath,
		baseTokens: ReadonlyMap<string, DirectoryPath | string>,
		template: SpawnTemplate,
	): CommandExpander {
		return Object.freeze({
			expand: (
				probe: ProbeId,
				permissions: DomainPermissions,
				model: DomainModel,
			): Effect.Effect<LaunchCommand, Error> => {
				const perms = template.permissionsFor(permissions);
				const probeDir = sessionDir.child(probe);
				const tokens = new Map<string, DirectoryPath | string>([
					["<model>", template.modelFor(model)],
					["<permission>", perms.join(",")],
					...baseTokens,
					["<isolated-dir>", probeDir.child("isolated")],
					["<probe-dir>", probeDir],
				]);
				const handle = sessionDir.format((d) =>
					Buffer.from(`${probe}\n${d}`).toString("base64url"),
				);
				return LaunchCommand.expandWith(template, tokens, { perms, handle });
			},
		});
	}

	static fromYaml(doc: Document): Effect.Effect<LaunchCommand, Error> {
		const bin = doc.get("bin");
		const args = doc.get("args", true);
		const env = doc.get("env", true);
		if (
			typeof bin !== "string" ||
			bin.length === 0 ||
			!isSeq(args) ||
			!isMap(env)
		) {
			return Effect.fail(new Error("invalid launch plan"));
		}
		return Effect.all({
			args: Effect.forEach(args.items, LaunchCommand.readText),
			env: Effect.forEach(env.items, (pair) =>
				Effect.all([
					LaunchCommand.readText(pair.key),
					LaunchCommand.readText(pair.value),
				]),
			).pipe(Effect.map(Object.fromEntries)),
		}).pipe(Effect.map((p) => new LaunchCommand({ bin, ...p })));
	}

	static expander(
		sessionDir: DirectoryPath,
		probeBin: DirectoryPath,
		limit: Duration,
	): TemplateExpander {
		const baseTokens = new Map<string, DirectoryPath | string>([
			["<max-time>", `${EffectDuration.toSeconds(limit)}`],
			["<probe-bin>", probeBin],
			["<repo-dir>", sessionDir.child("repo")],
		]);
		return Object.freeze({
			forTemplate: (template: SpawnTemplate): CommandExpander =>
				LaunchCommand.commandExpander(sessionDir, baseTokens, template),
		});
	}

	writeInto(doc: Document): Document {
		doc.set("bin", this.bin);
		doc.set("args", [...this.args]);
		doc.set("env", { ...this.env });
		return doc;
	}

	spawnIn(
		probeDir: DirectoryPath,
		cwd: DirectoryPath,
	): Effect.Effect<ChildProcess, Error> {
		return Effect.try(() => {
			const fds = [
				probeDir.child("prompt.txt").format((r) => openSync(r, "r")),
				probeDir.child("agent.log").format((r) => openSync(r, "a")),
				probeDir.child("agent.err").format((r) => openSync(r, "a")),
			] as const;
			const proc = cwd.format((rawCwd) =>
				x(this.bin, [...this.args], {
					persist: true,
					nodeOptions: {
						cwd: rawCwd,
						detached: true,
						env: { ...this.env },
						stdio: [...fds],
					},
				}),
			);
			fds.forEach(closeSync);
			return proc.process;
		}).pipe(
			Effect.filterOrFail(
				(child): child is ChildProcess => child !== undefined,
				() => new Error("spawn failed"),
			),
		);
	}
}

Object.freeze(LaunchCommand);

export { type CommandExpander, LaunchCommand };
