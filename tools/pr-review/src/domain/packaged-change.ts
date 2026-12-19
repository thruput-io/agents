import type { Archive } from "./archive.ts";
import { Ledger } from "./ledger.ts";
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

	archives<Result>(
		read: (pair: readonly [TargetUrl, Archive, Archive]) => Result,
	): Result {
		return read([this.url, this.base, this.head]);
	}

	ledger(): Ledger {
		return Ledger.prepared(this.url);
	}
}

export { PackagedChange };
