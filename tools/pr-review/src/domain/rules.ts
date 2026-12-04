import type { Glossary } from "./glossary.ts";
import type { Probe } from "./probe.ts";
import type { Session } from "./session.ts";
import type { Probes } from "./task.ts";

interface Rules {
	probesIn: (session: Session) => Probes;
	probesBeside: (probe: Probe) => Probes;
	glossary: () => Glossary;
}

export type { Rules };
