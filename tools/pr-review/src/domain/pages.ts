import type { Effect } from "effect";
import type { Verdict } from "../generated/domain/domain.g.ts";
import type { NoPage, NotValid } from "./errors.ts";
import type { Forward } from "./forward.ts";
import type { Surface } from "./surface.ts";

type PageStanding = readonly [readonly Forward[], readonly Forward[], Surface];

interface Pages {
	total: () => Effect.Effect<readonly Forward[], NoPage>;
	at: (steps: readonly Forward[]) => Effect.Effect<Surface, NoPage>;
	viewAt: (steps: readonly Forward[]) => Effect.Effect<PageStanding, NoPage>;
	onSurface: (verdict: Verdict) => Effect.Effect<Verdict, NotValid>;
}

export type { PageStanding, Pages };
