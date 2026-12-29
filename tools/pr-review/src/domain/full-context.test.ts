import assert from "node:assert/strict";
import { test as it } from "node:test";
import type { FullContextManifestOutput } from "../generated/domain/domain.g.ts";
import { FullContext } from "./full-context.ts";

interface ManifestSnapshot {
	readonly manifestFrozen: boolean;
	readonly filesFrozen: boolean;
	readonly entriesFrozen: readonly (readonly [boolean, boolean])[];
	readonly manifest: FullContextManifestOutput;
}

const snapshotManifest = (
	manifest: FullContextManifestOutput,
): ManifestSnapshot => ({
	manifestFrozen: Object.isFrozen(manifest),
	filesFrozen: Object.isFrozen(manifest.files),
	entriesFrozen: manifest.files.map((entry): readonly [boolean, boolean] => [
		Object.isFrozen(entry),
		Object.isFrozen(entry.lines),
	]),
	manifest,
});

const snapshotsOf = (context: FullContext): readonly ManifestSnapshot[] => {
	const delivered: ManifestSnapshot[] = [];
	context.deliverTo({
		acceptManifest: (manifest: FullContextManifestOutput): void => {
			delivered.push(snapshotManifest(manifest));
		},
	});
	return delivered;
};

it("FullContext.of deep-freezes and delivers its validated manifest", () => {
	const rawLines = ["import { run } from './a.ts';"];
	const context = FullContext.of({
		files: [{ path: "src/caller.ts", lines: rawLines }],
	});
	rawLines.push("mutated-outside");

	assert.deepEqual(
		[Object.isFrozen(context), snapshotsOf(context)],
		[
			true,
			[
				{
					manifestFrozen: true,
					filesFrozen: true,
					entriesFrozen: [[true, true]],
					manifest: {
						files: [
							{
								path: "src/caller.ts",
								lines: ["import { run } from './a.ts';"],
							},
						],
					},
				},
			],
		],
	);
});
