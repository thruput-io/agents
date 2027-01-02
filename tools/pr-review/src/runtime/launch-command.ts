import { Buffer } from "node:buffer";
import type { ChildProcess } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { context, propagation } from "@opentelemetry/api";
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
		return val.format((r) => items.map((i) => i.replaceAll(token, r)));
	}

	private static withTraceEnv(
		base: Readonly<Record<string, string>>,
	): Readonly<Record<string, string>> {
		const carrier: Record<string, string> = {};
		propagation.inject(context.active(), carrier);
		const pairs = Object.entries(carrier).flatMap((entry) => {
			const [key, val] = entry;
			return [[key.toUpperCase(), val] as const].filter((p) => p.at(1) !== "");
		});
		return { ...Object.fromEntries(pairs), ...base };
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
		const env = LaunchCommand.withTraceEnv(
			Object.fromEntries([...pairs, ["REVIEW_PROBE", meta.handle]]),
		);
		return Effect.succeed(new LaunchCommand({ bin, args, env }));
	}

	static fromYaml(doc: Document): Effect.Effect<LaunchCommand, Error> {
		const bin = doc.get("bin");
		const args = doc.get("args", true);
		const env = doc.get("env", true);
		const bad = typeof bin !== "string" || bin.length === 0;
		if (bad || !isSeq(args) || !isMap(env)) {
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
				Object.freeze({
					expand: (
						probe: ProbeId,
						permissions: DomainPermissions,
						model: DomainModel,
					) => {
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
						const meta = { perms, handle };
						return LaunchCommand.expandWith(template, tokens, meta);
					},
				}),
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
			const env = LaunchCommand.withTraceEnv(this.env);
			const proc = cwd.format((rawCwd) =>
				x(this.bin, [...this.args], {
					persist: true,
					nodeOptions: { cwd: rawCwd, env, stdio: [...fds] },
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
