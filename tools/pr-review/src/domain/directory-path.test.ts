import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "./directory-path.ts";
import { NotValid } from "./errors.ts";

it("DirectoryPath.from validates absolute paths, rejects relative paths, and builds children", () => {
	const root = Effect.runSync(DirectoryPath.from("/work/session"));
	const child = root.child("repo");
	const relative = Effect.runSync(Effect.flip(DirectoryPath.from("relative")));

	assert.deepEqual(
		[root.format((raw) => raw), child.format((raw) => raw), relative],
		["/work/session", "/work/session/repo", NotValid],
	);
});
