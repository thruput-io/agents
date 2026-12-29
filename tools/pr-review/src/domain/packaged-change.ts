import type { Archive } from "./archive.ts";
import {
	ChangeSnapshots,
	type ChangeSnapshotsTarget,
} from "./change-snapshots.ts";
import type { TargetUrl } from "./target-url.ts";

class PackagedChange {
	private readonly snapshots: ChangeSnapshots;

	private constructor(snapshots: ChangeSnapshots) {
		this.snapshots = snapshots;
		Object.freeze(this);
	}

	static of(url: TargetUrl, base: Archive, head: Archive): PackagedChange {
		return new PackagedChange(ChangeSnapshots.of(url, base, head));
	}

	deliverSnapshotsTo(target: ChangeSnapshotsTarget): void {
		this.snapshots.deliverTo(target);
	}
}

export { PackagedChange };
