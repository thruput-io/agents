import type { ProbeId } from "../generated/domain/domain.g.ts";
import type { ProbeDir } from "./probe-dir.ts";

interface ValidatedWorkdir {
	probe: (handle: ProbeId) => ProbeDir;
}

export type { ValidatedWorkdir };
