import { Effect, Duration as EffectDuration } from "effect";
import type { Duration } from "effect/Duration";
import type { DirectoryPath } from "../domain/directory-path.ts";
import type { DomainPermissions } from "../domain/domain-permissions.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import { type CommandExpander, LaunchCommand } from "./launch-command.ts";
import { ProbePrompt } from "./probe-prompt.ts";
import type { SpawnTemplate } from "./spawn-template.ts";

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

	prompt(): ProbePrompt {
		return ProbePrompt.forBin(this.probeBin);
	}

	commandsFor(template: SpawnTemplate): CommandExpander {
		return LaunchCommand.expander(
			this.sessionDir,
			this.probeBin,
			this.limit,
		).forTemplate(template);
	}
}

Object.freeze(LaunchSession);

export { LaunchSession };
