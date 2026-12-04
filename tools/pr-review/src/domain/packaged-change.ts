import type { Effect } from "effect";
import type { Archive } from "./archive.ts";
import type { HostError } from "./host-error.ts";
import type { TargetUrl } from "./target-url.ts";

interface PackagedChange {
	readArchives: () => Effect.Effect<
		readonly [TargetUrl, Archive, Archive],
		HostError
	>;
}

export type { PackagedChange };
