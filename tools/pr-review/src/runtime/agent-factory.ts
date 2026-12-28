import { Effect } from "effect";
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
import type { ProbeId } from "../generated/domain/domain.g.ts";
import { buildPlan, type LaunchPlan } from "./launch-plan.ts";
import { markAcked, reconcileProbe } from "./probe-watchdog.ts";
import { launchProcess, stopPid } from "./process-control.ts";
import { type SpawnInput, SpawnTemplate } from "./spawn-template.ts";
import { resolveTimeouts, type TimeoutOverrides } from "./timeouts.ts";

interface ProcessRuntime {
	readonly sessionDir: DirectoryPath;
	readonly maxTimeSeconds: number;
	readonly probeBin: DirectoryPath;
	readonly launch: (
		plan: LaunchPlan,
		id: ProbeId,
	) => Effect.Effect<ProbeId, Error>;
	readonly stop: (
		pidFile: DirectoryPath,
		id: ProbeId,
	) => Effect.Effect<ProbeId>;
}

class AgentFactory implements AgentsFactory {
	private readonly template: SpawnTemplate;
	private readonly runtime: ProcessRuntime;

	private constructor(template: SpawnTemplate, runtime: ProcessRuntime) {
		this.template = template;
		this.runtime = runtime;
		Object.freeze(this);
	}

	static create(
		[sessionDir, probeBin]: readonly [DirectoryPath, DirectoryPath],
		template: SpawnTemplate,
		maxTimeSeconds: number,
	): AgentFactory {
		return new AgentFactory(template, {
			sessionDir,
			maxTimeSeconds,
			probeBin,
			launch: launchProcess,
			stop: stopPid,
		});
	}

	static providerFor(spec: SpawnInput, rawProbeBin: string): AgentsProvider {
		const template = SpawnTemplate.from(spec);
		return {
			forSession: (
				sessionDir: DirectoryPath,
				maxTimeSeconds: number,
			): AgentsFactory => ({
				spawn: (
					probe: ProbeId,
					permissions: DomainPermissions,
					model: DomainModel,
				): Effect.Effect<SubAgent, NotStarted> =>
					DirectoryPath.from(rawProbeBin).pipe(
						Effect.mapError(() => NotStarted),
						Effect.flatMap((probeBin) =>
							AgentFactory.create(
								[sessionDir, probeBin],
								template,
								maxTimeSeconds,
							).spawn(probe, permissions, model),
						),
					),
			}),
		};
	}

	static subAgent(probe: ProbeId, sessionDir: DirectoryPath): SubAgent {
		const rawSession = sessionDir.format((raw) => raw);
		const pidFile = sessionDir.child(probe, "pid");
		return {
			terminate: (): Effect.Effect<ProbeId> => stopPid(pidFile, probe),
			acknowledge: (): Effect.Effect<void> => markAcked(rawSession, probe),
		};
	}

	static reconciler(overrides: TimeoutOverrides): AgentReconciler {
		return {
			reconcile: (
				sessionDir: DirectoryPath,
				probes: readonly ProbeId[],
				maxTimeSeconds: number,
			): Effect.Effect<void> => {
				const rawSession = sessionDir.format((raw) => raw);
				const timeouts = resolveTimeouts(maxTimeSeconds, overrides);
				return Effect.forEach(probes, (probe) =>
					reconcileProbe(rawSession, probe, timeouts),
				).pipe(Effect.asVoid);
			},
		};
	}

	static over(template: SpawnTemplate, runtime: ProcessRuntime): AgentFactory {
		return new AgentFactory(template, runtime);
	}

	spawn(
		probe: ProbeId,
		permissions: DomainPermissions,
		model: DomainModel,
	): Effect.Effect<SubAgent, NotStarted> {
		const plan = buildPlan(
			[probe, permissions, model],
			this.template,
			this.runtime,
		);
		const { sessionDir, launch, stop } = this.runtime;
		const pidFile = sessionDir.child(probe, "pid");
		return launch(plan, probe).pipe(
			Effect.mapError((err: Error): NotStarted => NotStarted.fromCause(err)),
			Effect.map(
				(id: ProbeId): SubAgent => ({
					terminate: (): Effect.Effect<ProbeId> => stop(pidFile, id),
					acknowledge: (): Effect.Effect<void> =>
						markAcked(
							sessionDir.format((raw) => raw),
							id,
						),
				}),
			),
		);
	}
}

export { AgentFactory };
