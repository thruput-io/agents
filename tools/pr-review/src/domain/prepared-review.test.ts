import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { ChangedFilesManifestOutput } from "../generated/domain/domain.g.ts";
import { DirectoryPath } from "./directory-path.ts";
import { PreparedReview } from "./prepared-review.ts";
import { Session } from "./session.ts";
import { TargetUrl } from "./target-url.ts";

interface PreparedSnapshot {
	readonly session: Session;
	readonly manifestFrozen: boolean;
	readonly pathsFrozen: boolean;
	readonly changed: ChangedFilesManifestOutput;
}

const snapshotsOf = (prepared: PreparedReview): readonly PreparedSnapshot[] => {
	const delivered: PreparedSnapshot[] = [];
	prepared.deliverTo({
		acceptPrepared: (
			session: Session,
			changed: ChangedFilesManifestOutput,
		): void => {
			delivered.push({
				session,
				manifestFrozen: Object.isFrozen(changed),
				pathsFrozen: Object.isFrozen(changed.changedFiles),
				changed,
			});
		},
	});
	return delivered;
};

it("PreparedReview.of deep-freezes and delivers session and changed paths", () => {
	const sampleSession = Session.of(
		Effect.runSync(DirectoryPath.from("/work/s1")),
		TargetUrl.of("https://github.com/org/repo/pull/7"),
	);
	const rawFiles = ["src/a.ts", "src/b.ts"];
	const prepared = PreparedReview.of(sampleSession, { changedFiles: rawFiles });
	rawFiles.push("src/mutated.ts");

	assert.deepEqual(
		[Object.isFrozen(prepared), snapshotsOf(prepared)],
		[
			true,
			[
				{
					session: sampleSession,
					manifestFrozen: true,
					pathsFrozen: true,
					changed: { changedFiles: ["src/a.ts", "src/b.ts"] },
				},
			],
		],
	);
});
