import fs, { existsSync } from "node:fs";
import { join } from "node:path";
import { type Zippable, zipSync } from "fflate";
import git, { type TreeEntry } from "isomorphic-git";

type RepoDir = Parameters<typeof git.findRoot>[0]["filepath"];
type RefName = Parameters<typeof git.resolveRef>[0]["ref"];
type Oid = Parameters<typeof git.readTree>[0]["oid"];

const gitdirOf = (repoPath: RepoDir): RepoDir => {
	const nested = join(repoPath, ".git");

	if (existsSync(nested)) {
		return nested;
	}

	return repoPath;
};

const entryPath = (prefix: string, name: string): string => {
	if (prefix.length === 0) {
		return name;
	}

	return `${prefix}/${name}`;
};

const readEntryBlobs =
	(gitdir: RepoDir, prefix: string) =>
	async (
		entry: TreeEntry,
	): Promise<readonly (readonly [string, Uint8Array])[]> => {
		const filepath = entryPath(prefix, entry.path);

		if (entry.type === "tree") {
			return collectTreeBlobs(gitdir, entry.oid, filepath);
		}

		if (entry.type === "blob") {
			const { blob } = await git.readBlob({ fs, gitdir, oid: entry.oid });
			return [[filepath, blob]];
		}

		return [];
	};

const collectTreeBlobs = async (
	gitdir: RepoDir,
	treeOid: Oid,
	prefix: string,
): Promise<readonly (readonly [string, Uint8Array])[]> => {
	const { tree } = await git.readTree({ fs, gitdir, oid: treeOid });
	const groups = await Promise.all(tree.map(readEntryBlobs(gitdir, prefix)));

	return groups.flat();
};

const zipTree = async (gitdir: RepoDir, treeOid: Oid): Promise<Uint8Array> => {
	const entries = await collectTreeBlobs(gitdir, treeOid, "");
	const files: Zippable = Object.fromEntries(entries);

	return zipSync(files);
};

const resolvePair = async (
	gitdir: RepoDir,
	[base, head]: readonly [RefName, RefName],
): Promise<readonly [Oid, Oid]> => {
	const baseOid = await git.resolveRef({ fs, gitdir, ref: base });
	const headOid = await git.resolveRef({ fs, gitdir, ref: head });

	return [baseOid, headOid];
};

const checkLocalRepo = async (
	repoPath: RepoDir,
	refs: readonly [RefName, RefName],
): Promise<void> => {
	await resolvePair(gitdirOf(repoPath), refs);
};

const zipLocalRepoRange = async (
	repoPath: RepoDir,
	refs: readonly [RefName, RefName],
): Promise<readonly [Uint8Array, Uint8Array]> => {
	const gitdir = gitdirOf(repoPath);
	const [baseOid, headOid] = await resolvePair(gitdir, refs);
	const [mergeBase] = await git.findMergeBase({
		fs,
		gitdir,
		oids: [baseOid, headOid],
	});

	if (mergeBase === undefined) {
		return new Promise<readonly [Uint8Array, Uint8Array]>(
			(_resolve, reject) => {
				reject(new Error(`no merge base for ${baseOid}`));
			},
		);
	}

	const [baseCommit, headCommit] = await Promise.all([
		git.readCommit({ fs, gitdir, oid: mergeBase }),
		git.readCommit({ fs, gitdir, oid: headOid }),
	]);
	const [baseZip, headZip] = await Promise.all([
		zipTree(gitdir, baseCommit.commit.tree),
		zipTree(gitdir, headCommit.commit.tree),
	]);

	return [baseZip, headZip];
};

const localGitClient = {
	checkRepo: checkLocalRepo,
	zipRange: zipLocalRepoRange,
} as const;

export type { RefName, RepoDir };
export { localGitClient };
