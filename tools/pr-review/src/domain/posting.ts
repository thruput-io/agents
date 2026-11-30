import type { Effect } from "effect";
import type { TargetUrl } from "../domain/target-url.ts";
import type { HostError } from "./host-error.ts";
import type { Verdict } from "./verdict.ts";

interface Outcome {
	readonly verdicts: readonly Verdict[];
}

interface Poster {
	postReport: (
		url: TargetUrl,
		outcome: Outcome,
	) => Effect.Effect<Outcome, HostError>;
}

export type { Poster };
