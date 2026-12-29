import { mkdir, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { Effect } from "effect";
import { unzipSync } from "fflate";
import { x } from "tinyexec";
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
const FILE_SPLIT = /^diff --git /mu;
const FILE_PATCH =
	/^[^\r\n]+\r?\n(?:(?!@@ )[^\r\n]*\r?\n)*\+\+\+ b\/(?<path>[^\r\n]+)\r?\n@@ [^\r\n]*\r?\n(?<body>[\s\S]*)$/u;
const LINE_BREAK = /\r?\n/u;
const CONTEXT_LINE = /^ (?<text>.*)$/u;
const ADDED_LINE = /^\+(?<text>.*)$/u;
type FileToWrite = readonly [string, Uint8Array];
interface HunkState {
	readonly file: SurfaceFile;
	readonly context: readonly string[];
	readonly surface: readonly {
		readonly idToReportViolationOn: string;
		readonly text: string;
	}[];
	readonly lineNo: number;
	readonly hasSurface: boolean;
}

const runGit = async (
	d: DirectoryPath,
	a: readonly string[],
): Promise<string> => {
	const cwd = d.format((r) => resolve(r));
	return (await x("git", [...a], { throwOnError: true, nodeOptions: { cwd } }))
		.stdout;
};

const flushContext = (s: HunkState): HunkState => {
	if (s.context.length === 0) {
		return s;
	}
	const frag = { kind: "context" as const, lines: [...s.context] };
	const file = { path: s.file.path, fragments: [...s.file.fragments, frag] };
	return { ...s, file, context: [] };
};

const flushSurface = (s: HunkState): HunkState => {
	if (s.surface.length === 0) {
		return s;
	}
	const lines = [...s.surface];
	const frag = { kind: "surface" as const, side: "head" as const, lines };
	const file = { path: s.file.path, fragments: [...s.file.fragments, frag] };
	return { ...s, file, surface: [], hasSurface: true };
};

const stepHunkLine = (s: HunkState, line: string): HunkState => {
	const ctx = CONTEXT_LINE.exec(line)?.[1];
	if (ctx !== undefined) {
		const context = [...s.context, ctx];
		return { ...flushSurface(s), context, lineNo: s.lineNo + 1 };
	}
	const added = ADDED_LINE.exec(line)?.[1];
	if (added !== undefined) {
		const idToReportViolationOn = [s.file.path, s.lineNo].join(":");
		const surface = [...s.surface, { idToReportViolationOn, text: added }];
		return { ...flushContext(s), surface, lineNo: s.lineNo + 1 };
	}
	return s;
};

const parseFileBlock = (block: string): readonly SurfaceFile[] => {
	const patch = FILE_PATCH.exec(block);
	if (patch?.[1] === undefined || patch[2] === undefined) {
		return [];
	}
	const init: HunkState = {
		file: { path: patch[1], fragments: [] },
		context: [],
		surface: [],
		lineNo: 1,
		hasSurface: false,
	};
	const folded = patch[2].split(LINE_BREAK).reduce(stepHunkLine, init);
	const done = flushSurface(flushContext(folded));
	if (!done.hasSurface) {
		return [];
	}
	return [done.file];
};

const repoRootDir = (s: Session): DirectoryPath => s.directory().child("repo");

const readSurface = async (session: Session): Promise<Surface> => {
	const diffText = await runGit(repoRootDir(session), [
		"diff",
		"--no-color",
		"--no-ext-diff",
		"--no-renames",
		"--unified=999999",
		"refs/heads/base..refs/heads/head",
	]);
	return Surface.of(diffText.split(FILE_SPLIT).flatMap(parseFileBlock));
};

const decodeArchive = (
	repoDir: DirectoryPath,
	archive: Archive,
): Effect.Effect<readonly FileToWrite[], HostError> => {
	const r = repoDir.format((p) => resolve(p));
	return Effect.try(() =>
		archive.readBytes((b) => Object.entries(unzipSync(b))),
	).pipe(
		Effect.mapError((err: Error): HostError => HostError.adopt(err)),
		Effect.map((l) =>
			l.map((e) => [e[0], relative(r, resolve(r, e[0])), e[1]] as const),
		),
		Effect.filterOrFail(
			(l) => !l.some((i) => ESCAPES_ROOT.test(i[1])),
			(): HostError => HostError,
		),
		Effect.map((l) =>
			l
				.filter((i) => !(DIRECTORY_ENTRY.test(i[0]) || IGNORED_REL.test(i[1])))
				.map((i): FileToWrite => [resolve(r, i[1]), i[2]]),
		),
	);
};

const setConfig = (
	d: DirectoryPath,
	kv: readonly [string, string],
): Promise<string> => runGit(d, ["config", kv[0], kv[1]]);

const commitOrphanBranch = async (
	repoDir: DirectoryPath,
	files: readonly FileToWrite[],
	branch: readonly [string],
): Promise<void> => {
	await runGit(repoDir, ["switch", "--orphan", branch[0]]);
	await Promise.all(
		files.map(async (f) => {
			await mkdir(dirname(f[0]), { recursive: true });
			await writeFile(f[0], f[1]);
		}),
	);
	await runGit(repoDir, ["add", "-A"]);
	await runGit(repoDir, ["commit", "--allow-empty", "-m", branch[0]]);
};

const initSessionRepo = async (
	repoDir: DirectoryPath,
	pairFiles: readonly [readonly FileToWrite[], readonly FileToWrite[]],
): Promise<void> => {
	await repoDir.format((raw) => mkdir(resolve(raw), { recursive: true }));
	await runGit(repoDir, ["init"]);
	await setConfig(repoDir, ["user.name", "pr-review"]);
	await setConfig(repoDir, ["user.email", "pr-review@localhost"]);
	await setConfig(repoDir, ["commit.gpgsign", "false"]);
	await commitOrphanBranch(repoDir, pairFiles[0], ["base"]);
	await commitOrphanBranch(repoDir, pairFiles[1], ["head"]);
};

const writeSession = (
	s: Session,
	p: readonly [TargetUrl, Archive, Archive],
): Effect.Effect<Session, HostError> => {
	const d = repoRootDir(s);
	return Effect.all([decodeArchive(d, p[1]), decodeArchive(d, p[2])]).pipe(
		Effect.flatMap((pairFiles) =>
			Effect.tryPromise(() => initSessionRepo(d, pairFiles)).pipe(
				Effect.mapError((err: Error): HostError => HostError.adopt(err)),
			),
		),
		Effect.as(s),
	);
};

const surfaceStore: ChangePersistence = {
	read: (s: Session): Effect.Effect<Surface, NotValid> =>
		Effect.tryPromise(() => readSurface(s)).pipe(
			Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		),
	write: (s: Session, c: PackagedChange): Effect.Effect<Session, HostError> =>
		c.archives((p) => writeSession(s, p)),
};

export { surfaceStore };
