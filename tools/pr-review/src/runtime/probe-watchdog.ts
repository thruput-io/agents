import { existsSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { Effect, Duration as EffectDuration } from "effect";
import type { Duration } from "effect/Duration";
import type { DirectoryPath } from "../domain/directory-path.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import { LaunchPlan } from "./launch-plan.ts";
import { ProbeTelemetry } from "./probe-telemetry.ts";
import type { ProcessControl } from "./process-control.ts";
import type { ProbeTimeouts } from "./timeouts.ts";

class ProbeWatchdog {
	private readonly control: ProcessControl;

	private constructor(control: ProcessControl) {
		this.control = control;
		Object.freeze(this);
	}

	private static clearAcked(probeDir: DirectoryPath): void {
		const ackFile = probeDir.child("acked");
		if (ackFile.format(existsSync)) {
			ackFile.format(unlinkSync);
		}
	}

	private static expiredPlan(
		probeDir: DirectoryPath,
		marker: DirectoryPath,
		limit: Duration,
	): Effect.Effect<LaunchPlan, Error> {
		if (!marker.format(existsSync)) {
			return Effect.fail(new Error("no marker"));
		}
		const ageMs = Date.now() - marker.format((raw) => statSync(raw).mtimeMs);
		if (ageMs <= EffectDuration.toMillis(limit)) {
			return Effect.fail(new Error("within limit"));
		}
		return LaunchPlan.read(probeDir.child("plan.yaml"));
	}

	private static findExpiredPlan(
		probeDir: DirectoryPath,
		timeouts: ProbeTimeouts,
	): Effect.Effect<LaunchPlan, Error> {
		const ackFile = probeDir.child("acked");
		if (ackFile.format(existsSync)) {
			return ProbeWatchdog.expiredPlan(
				probeDir,
				ackFile,
				EffectDuration.millis(timeouts.execTimeoutMs),
			);
		}
		return ProbeWatchdog.expiredPlan(
			probeDir,
			probeDir.child("pid"),
			EffectDuration.millis(timeouts.ackTimeoutMs),
		);
	}

	private launchRespawn(
		plan: LaunchPlan,
		probe: ProbeId,
	): Effect.Effect<ProbeId> {
		const span = ProbeTelemetry.startRespawn(probe);
		const onOk = (): Effect.Effect<void> => Effect.sync(() => span.finishOk());
		const onErr = (): Effect.Effect<void> =>
			Effect.sync(() => span.finishError());
		return this.control.launch(plan, probe).pipe(
			Effect.tap(onOk),
			Effect.tapError(onErr),
			Effect.catch(() => Effect.succeed(probe)),
		);
	}

	private respawn(
		probeDir: DirectoryPath,
		probe: ProbeId,
		plan: LaunchPlan,
	): Effect.Effect<ProbeId> {
		return Effect.suspend(() => {
			ProbeTelemetry.recordTimeout(probe);
			const clearAck = (): Effect.Effect<void> =>
				Effect.sync(() => ProbeWatchdog.clearAcked(probeDir));
			return this.control.stop(probeDir.child("pid"), probe).pipe(
				Effect.tap(clearAck),
				Effect.flatMap(() => this.launchRespawn(plan, probe)),
				Effect.as(probe),
			);
		});
	}

	static create(control: ProcessControl): ProbeWatchdog {
		return new ProbeWatchdog(control);
	}

	static acknowledge(
		probeDir: DirectoryPath,
		probe: ProbeId,
	): Effect.Effect<ProbeId> {
		const ackFile = probeDir.child("acked");
		return Effect.try(() => {
			ackFile.format((raw) => writeFileSync(raw, "", "utf8"));
			ProbeTelemetry.recordAck(probe);
		}).pipe(
			Effect.catch(() => Effect.void),
			Effect.as(probe),
		);
	}

	reconcile(
		sessionDir: DirectoryPath,
		probe: ProbeId,
		timeouts: ProbeTimeouts,
	): Effect.Effect<ProbeId> {
		const probeDir = sessionDir.child(probe);
		return Effect.suspend(() =>
			ProbeWatchdog.findExpiredPlan(probeDir, timeouts),
		).pipe(
			Effect.flatMap((plan) => this.respawn(probeDir, probe, plan)),
			Effect.catch(() => Effect.succeed(probe)),
		);
	}
}

Object.freeze(ProbeWatchdog);

export { ProbeWatchdog };
