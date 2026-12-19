import { Effect } from "effect";
import { Archive } from "./archive.ts";
import type { HostError } from "./errors.ts";
import type { TargetUrl } from "./target-url.ts";

class PackagedChange {
	private readonly url: TargetUrl;
	private readonly base: Archive;
	private readonly head: Archive;

	private constructor(url: TargetUrl, base: Archive, head: Archive) {
		this.url = url;
		this.base = base;
		this.head = head;
		Object.freeze(this);
	}

	static of(url: TargetUrl, base: Archive, head: Archive): PackagedChange {
		return new PackagedChange(url, base, head);
	}

	static fromPair([url, base, head]: readonly [
		TargetUrl,
		Archive,
		Archive,
	]): PackagedChange {
		return new PackagedChange(url, base, head);
	}

	static fromRefs<Refs>(
		url: TargetUrl,
		refs: Effect.Effect<Refs, import("./host.ts").NotReviewable>,
		load: (
			refs: Refs,
		) => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
	): Effect.Effect<PackagedChange, import("./host.ts").NotReviewable> {
		return refs.pipe(
			Effect.flatMap((resolved) => Archive.loadPair(url, () => load(resolved))),
			Effect.map(PackagedChange.fromPair),
		);
	}

	archives<Result>(
		read: (pair: readonly [TargetUrl, Archive, Archive]) => Result,
	): Result {
		return read([this.url, this.base, this.head]);
	}
}

export { PackagedChange };
