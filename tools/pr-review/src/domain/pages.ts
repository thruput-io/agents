import type { Effect } from "effect";
import type { NoPage } from "./errors.ts";
import type { Forward } from "./forward.ts";
import type { Page } from "./page.ts";
import type { PageView } from "./page-view.ts";

interface Pages {
	total: () => Effect.Effect<readonly Forward[], NoPage>;
	at: (steps: readonly Forward[]) => Effect.Effect<Page, NoPage>;
	viewAt: (steps: readonly Forward[]) => Effect.Effect<PageView, NoPage>;
}

export type { Pages };
