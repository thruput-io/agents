import type { Archive } from "./archive.ts";
import type { TargetUrl } from "./target-url.ts";

interface ChangeSnapshotsTarget {
	readonly acceptSnapshots: (
		url: TargetUrl,
		base: Archive,
		head: Archive,
	) => void;
}

class ChangeSnapshots {
	private readonly url: TargetUrl;
	private readonly base: Archive;
	private readonly head: Archive;

	private constructor(url: TargetUrl, base: Archive, head: Archive) {
		this.url = url;
		this.base = base;
		this.head = head;
		Object.freeze(this);
	}

	static of(url: TargetUrl, base: Archive, head: Archive): ChangeSnapshots {
		return new ChangeSnapshots(url, base, head);
	}

	deliverTo(target: ChangeSnapshotsTarget): void {
		target.acceptSnapshots(this.url, this.base, this.head);
	}
}

export type { ChangeSnapshotsTarget };
export { ChangeSnapshots };
