import type { Effect } from "effect";
import type { NoPage } from "./errors.ts";
import type { Forward } from "./forward.ts";
import type { Page } from "./page.ts";

type PageStanding = readonly [readonly Forward[], readonly Forward[], Page];

interface Pages {
	total: () => Effect.Effect<readonly Forward[], NoPage>;
	at: (steps: readonly Forward[]) => Effect.Effect<Page, NoPage>;
	viewAt: (steps: readonly Forward[]) => Effect.Effect<PageStanding, NoPage>;
}

export type { PageStanding, Pages };
