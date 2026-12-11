import type { Effect } from "effect";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import type { NotStarted } from "./errors.ts";

interface Agent {
	spawn: (probe: ProbeId) => Effect.Effect<ProbeId, NotStarted>;
	terminate: (probe: ProbeId) => Effect.Effect<ProbeId>;
}

export type { Agent };
