import { Effect } from "effect";
import { HostError } from "./errors.ts";
import type { TargetUrl } from "./target-url.ts";

class Archive {
	private readonly bytes: Uint8Array;

	private constructor(bytes: Uint8Array) {
		this.bytes = bytes;
		Object.freeze(this);
	}

	static of(bytes: Uint8Array): Archive {
		return new Archive(bytes);
	}

	static loadPair(
		url: TargetUrl,
		load: () => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
	): Effect.Effect<readonly [TargetUrl, Archive, Archive], HostError> {
		return load().pipe(
			Effect.mapError((err: Error): HostError => HostError.fromCause(err)),
			Effect.map(([baseZip, headZip]) => [
				url,
				Archive.of(baseZip),
				Archive.of(headZip),
			]),
		);
	}

	readBytes<Result>(read: (bytes: Uint8Array) => Result): Result {
		return read(this.bytes);
	}
}

export { Archive };
