import assert from "node:assert/strict";
import fs, { mkdtempSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strFromU8, unzipSync } from "fflate";
import git from "isomorphic-git";
import { encode } from "../../codecs/adapters/git-address.ts";
import { TargetUrl } from "../../domain/target-url.ts";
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
		Object.entries(unzipSync(zip)).map((pair) => {
			const [name, bytes] = pair;
			return [name, strFromU8(bytes)];
		}),
	);

it("checks refs and zips base and head trees from a local repository without mutating it", async () => {
	const repo = mkdtempSync(join(tmpdir(), "unit-git-tree-"));
	await commitBase(repo);
	await commitFeature(repo);
	const target = Effect.runSync(encode(TargetUrl.of(`${repo}@main..feature`)));

	const verified = await Effect.runPromise(localGitClient.checkRepo(target));
	const baseZip = await Effect.runPromise(localGitClient.zipBase(verified));
	const headZip = await Effect.runPromise(localGitClient.zipHead(verified));

	assert.deepEqual(
		[verified, unzipStrings(baseZip), unzipStrings(headZip)],
		[
			target,
			{ "src/one.ts": "first\nold\n", "gone.ts": "removed\n" },
			{ "src/one.ts": "first\nnew\n", "src/two.ts": "added\n" },
		],
	);
});

const commitBareRoot = async (
	gitdir: string,
	ref: string,
	file: { readonly path: string; readonly content: string },
): Promise<void> => {
	const oid = await git.writeBlob({
		fs,
		gitdir,
		blob: new TextEncoder().encode(file.content),
	});
	const tree = await git.writeTree({
		fs,
		gitdir,
		tree: [{ mode: "100644", path: file.path, oid, type: "blob" }],
	});
	await git.commit({
		fs,
		gitdir,
		ref,
		tree,
		parent: [],
		message: file.path,
		author,
	});
};

it("resolves a bare repository and falls back to base ref when commits share no merge base", async () => {
	const bare = mkdtempSync(join(tmpdir(), "unit-git-bare-"));
	await git.init({ fs, gitdir: bare, bare: true, defaultBranch: "base" });
	await commitBareRoot(bare, "refs/heads/base", {
		path: "a.txt",
		content: "base-only\n",
	});
	await commitBareRoot(bare, "refs/heads/topic", {
		path: "b.txt",
		content: "head-only\n",
	});
	const target = Effect.runSync(encode(TargetUrl.of(`${bare}@base..topic`)));

	const baseZip = await Effect.runPromise(localGitClient.zipBase(target));
	const headZip = await Effect.runPromise(localGitClient.zipHead(target));

	assert.deepEqual(
		[unzipStrings(baseZip), unzipStrings(headZip)],
		[{ "a.txt": "base-only\n" }, { "b.txt": "head-only\n" }],
	);
});
