import type { PathLike } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { Effect, Duration as EffectDuration } from "effect";
import type { Duration } from "effect/Duration";
import type {
	AgentReconciler,
	AgentsFactory,
	AgentsProvider,
	SubAgent,
} from "../domain/agent.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import type { DomainModel } from "../domain/domain-model.ts";
import type { DomainPermissions } from "../domain/domain-permissions.ts";
import { NotStarted } from "../domain/errors.ts";
import type { ProbeId, ProbesFile } from "../generated/domain/domain.g.ts";
import { LaunchPlan, type LaunchPlanner } from "./launch-plan.ts";
import { LaunchSession } from "./launch-session.ts";
import { ProbeWatchdog } from "./probe-watchdog.ts";
import { ProcessControl } from "./process-control.ts";
import { type SpawnInput, SpawnTemplate } from "./spawn-template.ts";
import { resolveTimeouts, type TimeoutOverrides } from "./timeouts.ts";

class AgentFactory {
	private readonly planner: LaunchPlanner;
	private readonly session: LaunchSession;
	private readonly control: ProcessControl;

	private constructor(
		planner: LaunchPlanner,
		session: LaunchSession,
		control: ProcessControl,
	) {
		this.planner = planner;
		this.session = session;
		this.control = control;
		Object.freeze(this);
	}

	private static resolveProbeBin(
		raw: PathLike,
	): Effect.Effect<DirectoryPath, NotStarted> {
		if (raw instanceof URL) {
			return Effect.try(() => fileURLToPath(raw)).pipe(
				Effect.mapError(() => NotStarted),
				Effect.flatMap((filePath) =>
					DirectoryPath.from(filePath).pipe(Effect.mapError(() => NotStarted)),
				),
			);
		}
		return DirectoryPath.from(raw.toString()).pipe(
			Effect.mapError(() => NotStarted),
		);
	}

	private static subAgentWith(
		probe: ProbeId,
		probeDir: DirectoryPath,
		control: ProcessControl,
	): SubAgent {
		const pidFile = probeDir.child("pid");
		return Object.freeze({
			terminate: (): Effect.Effect<ProbeId> => control.stop(pidFile, probe),
			acknowledge: (): Effect.Effect<void> =>
				ProbeWatchdog.acknowledge(probeDir, probe).pipe(Effect.asVoid),
		});
	}

	private static openSession(
		sessionDir: DirectoryPath,
		probeBin: PathLike,
		limit: Duration,
	): Effect.Effect<LaunchSession, NotStarted> {
		return AgentFactory.resolveProbeBin(probeBin).pipe(
			Effect.flatMap((resolved) =>
				LaunchSession.create(sessionDir, resolved, limit).pipe(
					Effect.mapError(() => NotStarted),
				),
			),
		);
	}

	private static sessionFactory(
		sessionDir: DirectoryPath,
		limit: Duration,
		provider: Readonly<{
			readonly template: SpawnTemplate;
			readonly probeBin: PathLike;
			readonly control: ProcessControl;
		}>,
	): AgentsFactory {
		return Object.freeze({
			spawn: (
				probe: ProbeId,
				permissions: DomainPermissions,
				model: DomainModel,
			): Effect.Effect<SubAgent, NotStarted> =>
				AgentFactory.openSession(sessionDir, provider.probeBin, limit).pipe(
					Effect.flatMap((session) =>
						AgentFactory.over(
							session,
							provider.template,
							provider.control,
						).spawn(probe, permissions, model),
					),
				),
		});
	}

	private spawnProbe(
		probe: ProbeId,
		permissions: DomainPermissions,
		model: DomainModel,
	): Effect.Effect<SubAgent, NotStarted> {
		return this.planner.plan(probe, permissions, model).pipe(
			Effect.flatMap((plan) => this.control.launch(plan, probe)),
			Effect.mapError((err: Error): NotStarted => NotStarted.fromCause(err)),
			Effect.map(
				(id: ProbeId): SubAgent =>
					AgentFactory.subAgentWith(
						id,
						this.session.childDir(id),
						this.control,
					),
			),
		);
	}

	static over(
		session: LaunchSession,
		template: SpawnTemplate,
		control: ProcessControl,
	): AgentsFactory {
		const factory = new AgentFactory(
			LaunchPlan.planner(session, template),
			session,
			control,
		);
		return Object.freeze({
			spawn: (
				probe: ProbeId,
				permissions: DomainPermissions,
				model: DomainModel,
			): Effect.Effect<SubAgent, NotStarted> =>
				factory.spawnProbe(probe, permissions, model),
		});
	}

	static providerFor(spec: SpawnInput, probeBin: PathLike): AgentsProvider {
		const provider = Object.freeze({
			template: SpawnTemplate.from(spec),
			probeBin,
			control: ProcessControl.system(),
		});
		return Object.freeze({
			forSession: (
				sessionDir: DirectoryPath,
				maxTimeSeconds: ProbesFile["maxTimeSeconds"],
			): AgentsFactory =>
				AgentFactory.sessionFactory(
					sessionDir,
					EffectDuration.seconds(maxTimeSeconds),
					provider,
				),
		});
	}

	static subAgent(probe: ProbeId, sessionDir: DirectoryPath): SubAgent {
		return AgentFactory.subAgentWith(
			probe,
			sessionDir.child(probe),
			ProcessControl.system(),
		);
	}

	static reconciler(overrides: TimeoutOverrides): AgentReconciler {
		const watchdog = ProbeWatchdog.create(ProcessControl.system());
		return Object.freeze({
			reconcile: (
				sessionDir: DirectoryPath,
				probes: readonly ProbeId[],
				maxTimeSeconds: ProbesFile["maxTimeSeconds"],
			): Effect.Effect<void> => {
				const timeouts = resolveTimeouts(maxTimeSeconds, overrides);
				return Effect.forEach(probes, (probe) =>
					watchdog.reconcile(sessionDir, probe, timeouts),
				).pipe(Effect.asVoid);
			},
		});
	}
}

Object.freeze(AgentFactory);

export { AgentFactory };
