import type { Effect } from "effect";
import type { ProbeId, ProbesFile } from "../generated/domain/domain.g.ts";
import type { DomainModel } from "./domain-model.ts";
import type { DomainPermissions } from "./domain-permissions.ts";
import type { NotStarted } from "./errors.ts";

interface SubAgent {
	terminate: () => Effect.Effect<ProbeId>;
}

interface AgentsFactory {
	spawn: (
		probe: ProbeId,
		permissions: DomainPermissions,
		model: DomainModel,
	) => Effect.Effect<SubAgent, NotStarted>;
}

interface AgentsProvider {
	forSession: (
		sessionDir: ProbesFile["acknowledgementRequest"],
		maxTimeSeconds: ProbesFile["maxTimeSeconds"],
	) => AgentsFactory;
}

export type { AgentsFactory, AgentsProvider, SubAgent };
