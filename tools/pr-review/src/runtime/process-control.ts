import type { ChildProcess } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { Effect, Duration as EffectDuration } from "effect";
import type { Duration } from "effect/Duration";
import type { DirectoryPath } from "../domain/directory-path.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import type { LaunchPlan } from "./launch-plan.ts";
import { ProcessId } from "./process-id.ts";

interface ProcessLauncher {
	readonly launch: (plan: LaunchPlan) => Effect.Effect<ChildProcess, Error>;
}

interface ProcessKiller {
	readonly terminate: (pid: ProcessId) => Effect.Effect<ProcessId, Error>;
}

class ProcessControl {
	private readonly launcher: ProcessLauncher;
	private readonly killer: ProcessKiller;
	private readonly startupWindow: Duration;

	private constructor(
		launcher: ProcessLauncher,
		killer: ProcessKiller,
		startupWindow: Duration,
	) {
		this.launcher = launcher;
		this.killer = killer;
		this.startupWindow = startupWindow;
		Object.freeze(this);
	}

	private static exitError(errFile: DirectoryPath, fallback: Error): Error {
		if (!errFile.format(existsSync)) {
			return fallback;
		}
		const text = errFile.format((raw) => readFileSync(raw, "utf8")).trim();
		if (text.length > 0) {
			return new Error(text);
		}
		return fallback;
	}

	private static exitOutcome(
		code: ChildProcess["exitCode"],
		plan: LaunchPlan,
		id: ProbeId,
	): Effect.Effect<ProbeId, Error> {
		if (code !== null && code !== 0) {
			return Effect.fail(
				ProcessControl.exitError(
					plan.errFile(),
					new Error(`exited with code ${code}`),
				),
			);
		}
		return Effect.succeed(id);
	}

	private static unlinkPid(pidFile: DirectoryPath): Effect.Effect<void> {
		return Effect.try(() => pidFile.format(unlinkSync)).pipe(
			Effect.catch(() => Effect.void),
		);
	}

	private static recordPid(child: ChildProcess, pidFile: DirectoryPath): void {
		if (child.pid !== undefined) {
			const pidText = `${child.pid}`;
			pidFile.format((raw) => writeFileSync(raw, pidText, "utf8"));
		}
	}

	private awaitWindow(
		child: ChildProcess,
		plan: LaunchPlan,
		id: ProbeId,
	): Effect.Effect<ProbeId, Error> {
		return Effect.callback((resume) => {
			const timer = setTimeout(() => {
				child.unref();
				resume(Effect.succeed(id));
			}, EffectDuration.toMillis(this.startupWindow));
			child.once("exit", (code) => {
				clearTimeout(timer);
				resume(ProcessControl.exitOutcome(code, plan, id));
			});
		});
	}

	private awaitStartup(
		child: ChildProcess,
		plan: LaunchPlan,
		id: ProbeId,
	): Effect.Effect<ProbeId, Error> {
		if (child.exitCode !== null) {
			return ProcessControl.exitOutcome(child.exitCode, plan, id);
		}
		return this.awaitWindow(child, plan, id);
	}

	private awaitSpawn(
		child: ChildProcess,
		plan: LaunchPlan,
		id: ProbeId,
	): Effect.Effect<ProbeId, Error> {
		return Effect.callback<ChildProcess, Error>((resume) => {
			child.once("error", (err) => resume(Effect.fail(err)));
			child.once("spawn", () => {
				ProcessControl.recordPid(child, plan.pidFile());
				resume(Effect.succeed(child));
			});
		}).pipe(Effect.flatMap((spawned) => this.awaitStartup(spawned, plan, id)));
	}

	static system(): ProcessControl {
		const defaultStartupMs = 500;
		const launcher: ProcessLauncher = Object.freeze({
			launch: (plan: LaunchPlan): Effect.Effect<ChildProcess, Error> =>
				plan.spawnDetached(),
		});
		const killer: ProcessKiller = Object.freeze({
			terminate: (pid: ProcessId): Effect.Effect<ProcessId, Error> =>
				pid.terminateTree(),
		});
		return ProcessControl.over(
			launcher,
			killer,
			EffectDuration.millis(defaultStartupMs),
		);
	}

	static over(
		launcher: ProcessLauncher,
		killer: ProcessKiller,
		startupWindow: Duration,
	): ProcessControl {
		return new ProcessControl(launcher, killer, startupWindow);
	}

	launch(plan: LaunchPlan, id: ProbeId): Effect.Effect<ProbeId, Error> {
		return this.launcher
			.launch(plan)
			.pipe(Effect.flatMap((child) => this.awaitSpawn(child, plan, id)));
	}

	stop(pidFile: DirectoryPath, id: ProbeId): Effect.Effect<ProbeId> {
		return ProcessId.read(pidFile).pipe(
			Effect.flatMap((pid) =>
				this.killer.terminate(pid).pipe(
					Effect.catch(() => Effect.void),
					Effect.flatMap(() => ProcessControl.unlinkPid(pidFile)),
				),
			),
			Effect.catch(() => Effect.void),
			Effect.as(id),
		);
	}
}

Object.freeze(ProcessControl);

export { ProcessControl };
