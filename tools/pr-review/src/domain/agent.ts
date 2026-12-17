import type { Effect } from "effect";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import type { DirectoryPath } from "./directory-path.ts";
import type { DomainModel } from "./domain-model.ts";
import type { DomainPermissions } from "./domain-permissions.ts";
import type { NotStarted } from "./errors.ts";

interface SubAgent {
	readonly terminate: () => Effect.Effect<ProbeId>;
	readonly acknowledge: () => Effect.Effect<void>;
}

interface AgentReconciler {
	readonly reconcile: (
		sessionDir: DirectoryPath,
		probes: readonly ProbeId[],
		maxTimeSeconds: number,
	) => Effect.Effect<void>;
}

interface AgentsFactory {
	readonly spawn: (
		probe: ProbeId,
		permissions: DomainPermissions,
		model: DomainModel,
	) => Effect.Effect<SubAgent, NotStarted>;
}

interface AgentsProvider {
	readonly forSession: (
		sessionDir: DirectoryPath,
		maxTimeSeconds: number,
	) => AgentsFactory;
}

export type { AgentReconciler, AgentsFactory, AgentsProvider, SubAgent };
