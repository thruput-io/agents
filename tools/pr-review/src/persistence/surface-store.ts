import fs from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { type Change, diffLines } from "diff";
import { Effect } from "effect";
import { strFromU8, unzipSync } from "fflate";
import git, { TREE as treeWalker, type WalkerEntry } from "isomorphic-git";
import type { Archive } from "../domain/archive.ts";
import type { DirectoryPath } from "../domain/directory-path.ts";
import { HostError, NotValid } from "../domain/errors.ts";
import type { PackagedChange } from "../domain/packaged-change.ts";
import type { ChangePersistence } from "../domain/persistance.ts";
import type { Session } from "../domain/session.ts";
import { Surface } from "../domain/surface.ts";
import type { TargetUrl } from "../domain/target-url.ts";
import type { SurfaceFile } from "../generated/domain/domain.g.ts";

const ESCAPES_ROOT = /^\.\.(?:\/|$)/u;
const DIRECTORY_ENTRY = /\/$/u;
const IGNORED_REL = /^(?:$|\.git(?:\/|$))/u;
const TRAILING_EOL = /\r?\n$/u;
const LINE_BREAK = /\r?\n/u;
const AUTHOR = { name: "pr-review", email: "pr-review@localhost" } as const;
type RepoEntry = readonly [string, Uint8Array];
type RepoFiles = readonly RepoEntry[];
type RepoPair = readonly [RepoFiles, RepoFiles];
type ArchiveTriple = readonly [TargetUrl, Archive, Archive];
type DiffRun = readonly [boolean, readonly string[]];
type TextTriple = readonly [string, string, string];
type OidBox = readonly [string];
type Files = readonly SurfaceFile[];
type Seed = readonly [number, SurfaceFile];
type Decoded = Effect.Effect<RepoFiles, HostError>;
type Saved = Effect.Effect<Session, HostError>;

const rawPath = (d: DirectoryPath): string => d.format((r) => resolve(r));

const mergeRuns = (r: readonly DiffRun[], p: Change): readonly DiffRun[] => {
	if (p.removed) {
		return r;
	}
	const isAdded = Boolean(p.added);
	const lines = p.value.replace(TRAILING_EOL, "").split(LINE_BREAK);
	const last = r.at(-1);
	if (last !== undefined && last[0] === isAdded) {
		return [...r.slice(0, -1), [isAdded, [...last[1], ...lines]]];
	}
	return [...r, [isAdded, lines]];
};

const buildFragment = (acc: Seed, run: DiffRun): Seed => {
	const [lineNo, file] = acc;
	const nextLine = lineNo + run[1].length;
	if (run[0]) {
		const lines = run[1].map((text, idx) => ({
			idToReportViolationOn: [file.path, lineNo + idx].join(":"),
			text,
		}));
		const frag = { kind: "surface" as const, side: "head" as const, lines };
		const fragments = [...file.fragments, frag];
		return [nextLine, { path: file.path, fragments }];
	}
	const frag = { kind: "context" as const, lines: [...run[1]] };
	return [nextLine, { path: file.path, fragments: [...file.fragments, frag] }];
};

const diffToSurface = (t: TextTriple): Files => {
	const runs = diffLines(t[1], t[2]).reduce(mergeRuns, []);
	if (!runs.some((r) => r[0])) {
		return [];
	}
	const seed: Seed = [1, { path: t[0], fragments: [] }];
	return [runs.reduce(buildFragment, seed)[1]];
};

const readBlob = async (d: DirectoryPath, o: OidBox): Promise<string> =>
	strFromU8((await git.readBlob({ fs, dir: rawPath(d), oid: o[0] })).blob);

const diffMod = async (d: DirectoryPath, t: TextTriple): Promise<Files> => {
	if (t[1] === t[2]) {
		return [];
	}
	const [b, h] = await Promise.all([readBlob(d, [t[1]]), readBlob(d, [t[2]])]);
	return diffToSurface([t[0], b, h]);
};

const walkMapper =
	(d: DirectoryPath) =>
	async (
		filepath: string,
		pair: Array<WalkerEntry | null>,
	): Promise<Files | undefined> => {
		const [base, head] = pair;
		if (!head || (await head.type()) !== "blob") {
			return;
		}
		const headOid = await head.oid();
		if (base && (await base.type()) === "blob") {
			return diffMod(d, [filepath, await base.oid(), headOid]);
		}
		return diffToSurface([filepath, "", await readBlob(d, [headOid])]);
	};

const readSurface = async (d: DirectoryPath): Promise<Surface> => {
	const dir = rawPath(d);
	await git.resolveRef({ fs, dir, ref: "refs/heads/head" });
	const base = treeWalker({ ref: "refs/heads/base" });
	const head = treeWalker({ ref: "refs/heads/head" });
	const groups: readonly Files[] = await git.walk({
		fs,
		dir,
		trees: [base, head],
		map: walkMapper(d),
	});
	return Surface.of(groups.flat());
};

const decodeArchive = (d: DirectoryPath, a: Archive): Decoded => {
	const r = rawPath(d);
	return Effect.try(() =>
		a.readBytes((b) => Object.entries(unzipSync(b))),
	).pipe(
		Effect.mapError((err: Error): HostError => HostError.adopt(err)),
		Effect.flatMap((l) => {
			const norm = l.map(
				(e) => [e[0], relative(r, resolve(r, e[0])), e[1]] as const,
			);
			if (norm.some((i) => ESCAPES_ROOT.test(i[1]))) {
				return Effect.fail(HostError);
			}
			const kept = norm.filter(
				(i) => !(DIRECTORY_ENTRY.test(i[0]) || IGNORED_REL.test(i[1])),
			);
			return Effect.succeed(kept.map((i): RepoEntry => [i[1], i[2]]));
		}),
	);
};

const stage = async (d: DirectoryPath, list: RepoFiles): Promise<void> => {
	const dir = rawPath(d);
	await Promise.all(
		list.map(async (e) => {
			const out = resolve(dir, e[0]);
			await mkdir(dirname(out), { recursive: true });
			await writeFile(out, e[1]);
		}),
	);
	await git.add({ fs, dir, filepath: list.map((e) => e[0]), force: true });
};

const removeDeleted = async (d: DirectoryPath, p: RepoPair): Promise<void> => {
	const dir = rawPath(d);
	const kept = new Set(p[1].map((e) => e[0]));
	const gone = p[0].map((e) => e[0]).filter((k) => !kept.has(k));
	await gone.reduce(async (prev, filepath) => {
		await prev;
		await rm(resolve(dir, filepath), { force: true });
		await git.remove({ fs, dir, filepath });
	}, Promise.resolve());
};

const initRepo = async (d: DirectoryPath, p: RepoPair): Promise<void> => {
	const dir = rawPath(d);
	await mkdir(dir, { recursive: true });
	await git.init({ fs, dir, defaultBranch: "base" });
	await stage(d, p[0]);
	await git.commit({ fs, dir, message: "base", author: AUTHOR });
	await git.branch({ fs, dir, ref: "head", checkout: true });
	await removeDeleted(d, p);
	await stage(d, p[1]);
	await git.commit({ fs, dir, message: "head", author: AUTHOR });
};

const writeRepo = (s: Session, p: ArchiveTriple): Saved => {
	const d = s.directory().child("repo");
	return Effect.all([decodeArchive(d, p[1]), decodeArchive(d, p[2])]).pipe(
		Effect.flatMap((pair) =>
			Effect.tryPromise(() => initRepo(d, pair)).pipe(
				Effect.mapError((err: Error): HostError => HostError.adopt(err)),
			),
		),
		Effect.as(s),
	);
};

const surfaceStore: ChangePersistence = {
	read: (s: Session): Effect.Effect<Surface, NotValid> =>
		Effect.tryPromise(() => readSurface(s.directory().child("repo"))).pipe(
			Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		),
	write: (s: Session, c: PackagedChange): Saved =>
		c.archives((p) => writeRepo(s, p)),
};

export { surfaceStore };
