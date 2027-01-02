import { Buffer } from "node:buffer";
import { Effect, Duration as EffectDuration } from "effect";
import type { Duration } from "effect/Duration";
import { Document } from "yaml";
import type { DirectoryPath } from "../domain/directory-path.ts";
import type { DomainModel } from "../domain/domain-model.ts";
import type { DomainPermissions } from "../domain/domain-permissions.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import { LaunchCommand } from "./launch-command.ts";
import type { SpawnTemplate } from "./spawn-template.ts";

interface CommandExpander {
	readonly expand: (
		probe: ProbeId,
		permissions: DomainPermissions,
		model: DomainModel,
	) => Effect.Effect<LaunchCommand, Error>;
}

class LaunchSession {
	private readonly sessionDir: DirectoryPath;
	private readonly probeBin: DirectoryPath;
	private readonly limit: Duration;

	private constructor(
		sessionDir: DirectoryPath,
		probeBin: DirectoryPath,
		limit: Duration,
	) {
		this.sessionDir = sessionDir;
		this.probeBin = probeBin;
		this.limit = limit;
		Object.freeze(this);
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

	private static applyTokens(
		tokens: ReadonlyMap<string, DirectoryPath | string>,
		items: readonly string[],
	): readonly string[] {
		return [...tokens].reduce(LaunchSession.applyEntry, items);
	}

	private static expandWith(
		template: SpawnTemplate,
		tokens: ReadonlyMap<string, DirectoryPath | string>,
		meta: Readonly<{
			readonly perms: readonly string[];
			readonly handle: string;
			readonly prompt: string;
		}>,
	): Effect.Effect<LaunchCommand, Error> {
		const permArgs = LaunchSession.applyTokens(tokens, meta.perms);
		const args = template.argsTemplate().flatMap((item) => {
			if (item === "<permission>") {
				return permArgs;
			}
			return LaunchSession.applyTokens(tokens, [item]);
		});
		const env = Object.entries(template.env()).flatMap((entry) =>
			LaunchSession.applyTokens(tokens, [entry[1]]).map(
				(val) => [entry[0], val] as const,
			),
		);
		return LaunchCommand.fromYaml(
			new Document({
				bin: template.bin(),
				args,
				env: Object.fromEntries([...env, ["REVIEW_PROBE", meta.handle]]),
				prompt: meta.prompt,
			}),
		);
	}

	private expandFor(
		template: SpawnTemplate,
		req: Readonly<{
			readonly probe: ProbeId;
			readonly permissions: DomainPermissions;
			readonly model: DomainModel;
		}>,
	): Effect.Effect<LaunchCommand, Error> {
		const perms = template.permissionsFor(req.permissions);
		const probeDir = this.sessionDir.child(req.probe);
		const tokens = new Map<string, DirectoryPath | string>([
			["<model>", template.modelFor(req.model)],
			["<permission>", perms.join(",")],
			["<max-time>", `${EffectDuration.toSeconds(this.limit)}`],
			["<probe-bin>", this.probeBin],
			["<isolated-dir>", probeDir.child("isolated")],
			["<repo-dir>", this.sessionDir.child("repo")],
			["<probe-dir>", probeDir],
		]);
		const handle = this.sessionDir.format((d) =>
			Buffer.from(`${req.probe}\n${d}`).toString("base64url"),
		);
		const prompt = this.probeBin.format(
			(b) =>
				`Run node ${b} instructions and follow every instruction it returns.`,
		);
		return LaunchSession.expandWith(template, tokens, {
			perms,
			handle,
			prompt,
		});
	}

	static create(
		sessionDir: DirectoryPath,
		probeBin: DirectoryPath,
		maxTime: Duration,
	): Effect.Effect<LaunchSession, Error> {
		const seconds = EffectDuration.toSeconds(maxTime);
		if (!Number.isFinite(seconds) || seconds <= 0) {
			return Effect.fail(new Error("maxTime must be positive"));
		}
		return Effect.succeed(new LaunchSession(sessionDir, probeBin, maxTime));
	}

	childDir(probe: ProbeId): DirectoryPath {
		return this.sessionDir.child(probe);
	}

	workDir(probe: ProbeId, permissions: DomainPermissions): DirectoryPath {
		return permissions.selectDir(
			this.sessionDir.child(probe),
			this.sessionDir.child("repo"),
		);
	}

	commandsFor(template: SpawnTemplate): CommandExpander {
		return Object.freeze({
			expand: (
				probe: ProbeId,
				permissions: DomainPermissions,
				model: DomainModel,
			): Effect.Effect<LaunchCommand, Error> =>
				this.expandFor(template, { probe, permissions, model }),
		});
	}
}

Object.freeze(LaunchSession);

export { LaunchSession };
