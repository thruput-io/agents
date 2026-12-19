import assert from "node:assert/strict";
import fs, { mkdtempSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test as it } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import git from "isomorphic-git";
import { localGitClient } from "./git-tree.ts";

const author = { name: "Test", email: "test@example.invalid" };

const writeRepoFile = async (
	dir: string,
	filepath: string,
	content: string,
): Promise<void> => {
	const full = join(dir, filepath);
	await mkdir(dirname(full), { recursive: true });
	await writeFile(full, content, "utf8");
	await git.add({ fs, dir, filepath });
};

const commitBase = async (dir: string): Promise<void> => {
	await git.init({ fs, dir, defaultBranch: "main" });
	await writeRepoFile(dir, "src/one.ts", "first\nold\n");
	await writeRepoFile(dir, "gone.ts", "removed\n");
	await git.commit({ fs, dir, message: "base", author });
};

const commitFeature = async (dir: string): Promise<void> => {
	await git.branch({ fs, dir, ref: "feature", checkout: true });
	await writeRepoFile(dir, "src/one.ts", "first\nnew\n");
	await writeRepoFile(dir, "src/two.ts", "added\n");
	await rm(join(dir, "gone.ts"));
	await git.remove({ fs, dir, filepath: "gone.ts" });
	await git.commit({ fs, dir, message: "feature", author });
};

const unzipStrings = (zip: Uint8Array): Record<string, string> =>
	Object.fromEntries(
		Object.entries(unzipSync(zip)).map(([name, bytes]) => [
			name,
			strFromU8(bytes),
		]),
	);

it("checks refs and zips base and head trees from a local repository without mutating it", async () => {
	const repo = mkdtempSync(join(tmpdir(), "unit-git-tree-"));
	await commitBase(repo);
	await commitFeature(repo);

	await localGitClient.checkRepo(repo, ["main", "feature"]);
	const [baseZip, headZip] = await localGitClient.zipRange(repo, [
		"main",
		"feature",
	]);

	assert.deepEqual(
		[unzipStrings(baseZip), unzipStrings(headZip)],
		[
			{ "src/one.ts": "first\nold\n", "gone.ts": "removed\n" },
			{ "src/one.ts": "first\nnew\n", "src/two.ts": "added\n" },
		],
	);
});
