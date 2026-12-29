import assert from "node:assert/strict";
import { test as it } from "node:test";
import type { RequestedContextOutput } from "../generated/domain/domain.g.ts";
import { ContextSelection } from "./context-selection.ts";

interface SelectionSnapshot {
	readonly manifestFrozen: boolean;
	readonly pathsFrozen: boolean;
	readonly requested: RequestedContextOutput;
}

const snapshotsOf = (
	selection: ContextSelection,
): readonly SelectionSnapshot[] => {
	const out: SelectionSnapshot[] = [];
	selection.deliverTo({
		acceptRequested: (requested: RequestedContextOutput): void => {
			out.push({
				manifestFrozen: Object.isFrozen(requested),
				pathsFrozen: Object.isFrozen(requested.paths),
				requested,
			});
		},
	});
	return out;
};

it("ContextSelection.of deep-freezes and delivers its validated paths", () => {
	const rawPaths = ["src/caller.ts", "src/caller.test.ts"];
	const selection = ContextSelection.of({ paths: rawPaths });
	rawPaths.push("src/extra.ts");

	assert.deepEqual(
		[Object.isFrozen(selection), snapshotsOf(selection)],
		[
			true,
			[
				{
					manifestFrozen: true,
					pathsFrozen: true,
					requested: { paths: ["src/caller.ts", "src/caller.test.ts"] },
				},
			],
		],
	);
});
