import type { Effect } from "effect";
import type { Probe } from "./probe.ts";
import type { Session } from "./session.ts";
import type { Probes } from "./task.ts";

interface TaskSource {
	probesIn: (session: Session) => Effect.Effect<Probes>;
	probesBeside: (probe: Probe) => Effect.Effect<Probes>;
}

export type { TaskSource };
