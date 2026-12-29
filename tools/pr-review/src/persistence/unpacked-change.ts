import fs from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { Effect } from "effect";
import { type Unzipped, unzipSync } from "fflate";
import git from "isomorphic-git";
import checkout from "../../schemas/checkout.json" with { type: "json" };
import { Archive } from "../domain/archive.ts";
import type { DirectoryPath } from "../domain/directory-path.ts";
import { HostError } from "../domain/errors.ts";
import type { PackagedChange } from "../domain/packaged-change.ts";
import type { TargetUrl } from "../domain/target-url.ts";
import type { FileAnchor } from "../generated/domain/domain.g.ts";

const ESCAPES_ROOT = /^\.\.(?:\/|$)/u;
const DIRECTORY_ENTRY = /\/$/u;
const IGNORED_REL = /^(?:$|\.git(?:\/|$))/u;

type Dir = DirectoryPath;
type Anchors = readonly FileAnchor[];
type TreeEffect = Effect.Effect<UnpackedTree, HostError>;
type ChangeEffect = Effect.Effect<UnpackedChange, HostError>;

interface ArchiveEntry {
	readonly location: FileAnchor;
	readonly writeToCheckout: (dir: Dir) => Promise<void>;
	readonly prune: (dir: Dir, kept: Anchors) => Promise<void>;
}

interface UnpackedTree {
	readonly locations: Anchors;
	readonly stageInto: (dir: Dir) => Promise<void>;
	readonly pruneRemoved: (dir: Dir, next: UnpackedTree) => Promise<void>;
}

const entryOf = (location: FileAnchor, content: Archive): ArchiveEntry =>
	Object.freeze({
		location,
		async writeToCheckout(repoDir: Dir): Promise<void> {
			const out = repoDir.child(location.file).format((raw) => resolve(raw));
			await mkdir(dirname(out), { recursive: true });
			await content.readBytes((bytes) => writeFile(out, bytes));
		},
		async prune(repoDir: Dir, kept: Anchors): Promise<void> {
			if (kept.some((item) => item.file === location.file)) {
				return;
			}
			const dir = repoDir.format((raw) => resolve(raw));
			await rm(resolve(dir, location.file), { force: true });
			await git.remove({ fs, dir, filepath: location.file });
		},
	});

const treeOf = (entries: readonly ArchiveEntry[]): UnpackedTree => {
	const locations = Object.freeze(entries.map((entry) => entry.location));
	return Object.freeze({
		locations,
		async stageInto(repoDir: Dir): Promise<void> {
			const dir = repoDir.format((raw) => resolve(raw));
			await Promise.all(entries.map((item) => item.writeToCheckout(repoDir)));
			const filepath = locations.map((anchor) => anchor.file);
			await git.add({ fs, dir, filepath, force: true });
		},
		async pruneRemoved(repoDir: Dir, next: UnpackedTree): Promise<void> {
			await entries.reduce(async (prev, entry) => {
				await prev;
				await entry.prune(repoDir, next.locations);
			}, Promise.resolve());
		},
	});
};

const decodeUnzipped = (repoDir: Dir, unzipped: Unzipped): TreeEffect => {
	const root = repoDir.format((raw) => resolve(raw));
	const items = Object.entries(unzipped).map((entry) => ({
		raw: entry[0],
		rel: relative(root, resolve(root, entry[0])),
		content: Archive.of(entry[1]),
	}));
	if (items.some((item) => ESCAPES_ROOT.test(item.rel))) {
		return Effect.fail(HostError);
	}
	const kept = items.filter(
		(item) => !(DIRECTORY_ENTRY.test(item.raw) || IGNORED_REL.test(item.rel)),
	);
	const list = kept.map((el) => entryOf({ file: el.rel }, el.content));
	return Effect.succeed(treeOf(list));
};

const decodeArchive = (dir: Dir, arc: Archive): TreeEffect =>
	Effect.try(() => arc.readBytes((bytes) => unzipSync(bytes))).pipe(
		Effect.mapError((err: Error): HostError => HostError.adopt(err)),
		Effect.flatMap((unzipped) => decodeUnzipped(dir, unzipped)),
	);

const commitNextBranch = async (
	repo: Dir,
	branch: FileAnchor,
	trees: readonly [UnpackedTree, UnpackedTree],
): Promise<void> => {
	const dir = repo.format((raw) => resolve(raw));
	await git.branch({ fs, dir, ref: branch.file, checkout: true });
	await trees[0].pruneRemoved(repo, trees[1]);
	await trees[1].stageInto(repo);
	await git.commit({ fs, dir, message: branch.file, author: checkout.author });
};

class UnpackedChange {
	private readonly baseTree: UnpackedTree;
	private readonly priorTrees: readonly UnpackedTree[];
	private readonly headTree: UnpackedTree;
	private constructor(
		baseTree: UnpackedTree,
		priorTrees: readonly UnpackedTree[],
		headTree: UnpackedTree,
	) {
		this.baseTree = baseTree;
		this.priorTrees = priorTrees;
		this.headTree = headTree;
		Object.freeze(this);
	}
	static unpack(dir: Dir, change: PackagedChange): ChangeEffect {
		const pairs: (readonly [Archive, Archive])[] = [];
		const priors: Archive[] = [];
		const snapshotTarget = {
			acceptSnapshots: (url: TargetUrl, base: Archive, head: Archive): void => {
				if (url) {
					pairs.push([base, head]);
				}
			},
		};
		const priorTarget = {
			acceptPriorArchive: (priorHead: Archive): void => {
				priors.push(priorHead);
			},
		};
		change.deliverSnapshotsTo(snapshotTarget);
		change.deliverPriorArchiveTo(priorTarget);
		return Effect.fromNullishOr(pairs[0]).pipe(
			Effect.mapError((): HostError => HostError),
			Effect.flatMap((pair) =>
				Effect.all([
					decodeArchive(dir, pair[0]),
					Effect.forEach(priors, (arc) => decodeArchive(dir, arc)),
					decodeArchive(dir, pair[1]),
				]).pipe(
					Effect.map(
						(trees) => new UnpackedChange(trees[0], trees[1], trees[2]),
					),
				),
			),
		);
	}
	async commitToRepo(repo: Dir): Promise<void> {
		const dir = repo.format((raw) => resolve(raw));
		await mkdir(dir, { recursive: true });
		await git.init({ fs, dir, defaultBranch: checkout.baseBranch });
		await this.baseTree.stageInto(repo);
		await git.commit({
			fs,
			dir,
			message: checkout.baseBranch,
			author: checkout.author,
		});
		const [priorTree] = this.priorTrees;
		if (priorTree === undefined) {
			await commitNextBranch(repo, { file: checkout.headBranch }, [
				this.baseTree,
				this.headTree,
			]);
		} else {
			await commitNextBranch(repo, { file: checkout.priorHeadBranch }, [
				this.baseTree,
				priorTree,
			]);
			await commitNextBranch(repo, { file: checkout.headBranch }, [
				priorTree,
				this.headTree,
			]);
		}
	}
}

export { UnpackedChange };
