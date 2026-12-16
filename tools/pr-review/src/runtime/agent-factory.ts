import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import type {
	AgentsFactory,
	AgentsProvider,
	SubAgent,
} from "../domain/agent.ts";
import type { DomainModel } from "../domain/domain-model.ts";
import type { DomainPermissions } from "../domain/domain-permissions.ts";
import { NotStarted } from "../domain/errors.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import { buildPlan, type LaunchPlan } from "./launch-plan.ts";
import { launchProcess, stopPid } from "./process-control.ts";
import { type SpawnInput, SpawnTemplate } from "./spawn-template.ts";

interface ProcessRuntime {
	readonly sessionDir: string;
	readonly maxTimeSeconds: number;
	readonly probeBin: string;
	readonly launch: (
		plan: LaunchPlan,
		id: ProbeId,
	) => Effect.Effect<ProbeId, Error>;
	readonly stop: (pidFile: string, id: ProbeId) => Effect.Effect<ProbeId>;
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
		sessionDir: string,
		template: SpawnTemplate,
		maxTimeSeconds: number,
	): AgentFactory {
		return new AgentFactory(template, {
			sessionDir,
			maxTimeSeconds,
			probeBin: join(
				dirname(fileURLToPath(import.meta.url)),
				"review-tool-probe.mjs",
			),
			launch: launchProcess,
			stop: stopPid,
		});
	}

	static providerFor(spec: SpawnInput): AgentsProvider {
		const template = SpawnTemplate.from(spec);
		return {
			forSession: (sessionDir: string, maxTimeSeconds: number): AgentsFactory =>
				AgentFactory.create(sessionDir, template, maxTimeSeconds),
		};
	}

	static subAgent(probe: ProbeId, sessionDir: string): SubAgent {
		const pidFile = join(sessionDir, probe, "pid");
		return { terminate: (): Effect.Effect<ProbeId> => stopPid(pidFile, probe) };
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
		const pidFile = join(sessionDir, probe, "pid");
		return launch(plan, probe).pipe(
			Effect.mapError((err: Error): NotStarted => NotStarted.fromCause(err)),
			Effect.map(
				(id: ProbeId): SubAgent => ({
					terminate: (): Effect.Effect<ProbeId> => stop(pidFile, id),
				}),
			),
		);
	}
}

export { AgentFactory };
