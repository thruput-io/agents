import fs, { existsSync } from "node:fs";
import { Effect } from "effect";
import { type Zippable, zipSync } from "fflate";
import git, { type ReadCommitResult, type TreeEntry } from "isomorphic-git";
import type { GitTargetUrl } from "../../codecs/adapters/git-address.ts";
import type { DirectoryPath } from "../../domain/index.ts";

class GitTree {
	private readonly filesystem: typeof fs;

	private constructor(filesystem: typeof fs) {
		this.filesystem = filesystem;
		Object.freeze(this);
	}

	static local(): GitTree {
		return new GitTree(fs);
	}

	private static gitdirOf(target: GitTargetUrl): DirectoryPath {
		const repo = target.repository();
		const nested = repo.child(".git");
		return nested.format((candidate) => {
			if (existsSync(candidate)) {
				return nested;
			}
			return repo;
		});
	}

	private static joinPath(
		prefix: TreeEntry["path"],
		name: TreeEntry["path"],
	): TreeEntry["path"] {
		if (prefix.length === 0) {
			return name;
		}
		return `${prefix}/${name}`;
	}

	private async readEntry(
		gitdir: TreeEntry["path"],
		prefix: TreeEntry["path"],
		entry: TreeEntry,
	): Promise<Zippable> {
		const filepath = GitTree.joinPath(prefix, entry.path);
		if (entry.type === "tree") {
			return this.collectTree(gitdir, entry.oid, filepath);
		}
		if (entry.type === "blob") {
			const read = await git.readBlob({
				fs: this.filesystem,
				gitdir,
				oid: entry.oid,
			});
			return { [filepath]: read.blob };
		}
		return {};
	}

	private async collectTree(
		gitdir: TreeEntry["path"],
		treeOid: TreeEntry["oid"],
		prefix: TreeEntry["path"],
	): Promise<Zippable> {
		const read = await git.readTree({
			fs: this.filesystem,
			gitdir,
			oid: treeOid,
		});
		const parts = await Promise.all(
			read.tree.map((entry) => this.readEntry(gitdir, prefix, entry)),
		);
		return Object.assign({}, ...parts);
	}

	private zipCommit(
		gitdir: DirectoryPath,
		commit: ReadCommitResult,
	): Promise<Uint8Array> {
		return gitdir.format(async (dir) =>
			zipSync(await this.collectTree(dir, commit.commit.tree, "")),
		);
	}

	private resolveRef(
		gitdir: TreeEntry["path"],
		ref: TreeEntry["path"],
	): Promise<TreeEntry["oid"]> {
		return git.resolveRef({ fs: this.filesystem, gitdir, ref });
	}

	private verifyRefs(
		gitdir: DirectoryPath,
		target: GitTargetUrl,
	): Promise<GitTargetUrl> {
		const range = target.range();
		return gitdir.format(async (dir) => {
			await this.resolveRef(dir, range.previousHead);
			await this.resolveRef(dir, range.newHead);
			return target;
		});
	}

	private readBaseCommit(
		gitdir: DirectoryPath,
		target: GitTargetUrl,
	): Promise<ReadCommitResult> {
		const range = target.range();
		return gitdir.format(async (dir) => {
			const baseOid = await this.resolveRef(dir, range.previousHead);
			const headOid = await this.resolveRef(dir, range.newHead);
			const bases = await git.findMergeBase({
				fs: this.filesystem,
				gitdir: dir,
				oids: [baseOid, headOid],
			});
			const mergeBase = bases.at(0);
			let baseTarget = baseOid;
			if (mergeBase !== undefined) {
				baseTarget = mergeBase;
			}
			return git.readCommit({
				fs: this.filesystem,
				gitdir: dir,
				oid: baseTarget,
			});
		});
	}

	private readHeadCommit(
		gitdir: DirectoryPath,
		target: GitTargetUrl,
	): Promise<ReadCommitResult> {
		const range = target.range();
		return gitdir.format(async (dir) => {
			const headOid = await this.resolveRef(dir, range.newHead);
			return git.readCommit({ fs: this.filesystem, gitdir: dir, oid: headOid });
		});
	}

	checkRepo(target: GitTargetUrl): Effect.Effect<GitTargetUrl, Error> {
		const gitdir = GitTree.gitdirOf(target);
		return Effect.tryPromise(() => this.verifyRefs(gitdir, target));
	}

	zipBase(target: GitTargetUrl): Effect.Effect<Uint8Array, Error> {
		const gitdir = GitTree.gitdirOf(target);
		return Effect.tryPromise(async () => {
			const commit = await this.readBaseCommit(gitdir, target);
			return this.zipCommit(gitdir, commit);
		});
	}

	zipHead(target: GitTargetUrl): Effect.Effect<Uint8Array, Error> {
		const gitdir = GitTree.gitdirOf(target);
		return Effect.tryPromise(async () => {
			const commit = await this.readHeadCommit(gitdir, target);
			return this.zipCommit(gitdir, commit);
		});
	}
}

Object.freeze(GitTree);

const localGitClient: GitTree = GitTree.local();

export { localGitClient };
