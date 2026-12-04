import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { Effect } from "effect";
import { unzipSync } from "fflate";
import {
	decodeArchive,
	decodeChange,
	decodeWorkdirSession,
	encodeCheckoutDir,
	encodeSessionDir,
	hostError,
	workdirFailed,
} from "../../codecs/persistence/session-place.ts";
import { noReview } from "../../codecs/persistence/stored-review.ts";
import type {
	Archive,
	Change,
	ChangeUnpacker,
	HostError,
	NoReview,
	PackagedChange,
	Page,
	Session,
	TargetUrl,
	Workdir,
	WorkdirFailed,
} from "../../domain/index.ts";
import type { WorkdirPath } from "../../generated/persistence/stored-place.g.ts";
import { diffPages, type ExtractedFiles } from "./diff-pages.ts";

const BASE_ARCHIVE = "base.zip";
const HEAD_ARCHIVE = "head.zip";

const isGitMetadata = (entryName: string): boolean =>
	entryName === ".git" || entryName.startsWith(".git/");

const isSafePath = (name: string): boolean =>
	!(
		name.length === 0 ||
		name.startsWith("/") ||
		name.includes("\\") ||
		name.includes("\0") ||
		name.split("/").includes("..")
	);

const safeEntries = (
	archive: Archive,
): Effect.Effect<ExtractedFiles, HostError> =>
	Effect.try({
		try: (): ExtractedFiles => archive.readBytes((bytes) => unzipSync(bytes)),
		catch: hostError,
	}).pipe(
		Effect.flatMap((raw: ExtractedFiles) => {
			const entries: [string, Uint8Array][] = [];

			for (const [name, bytes] of Object.entries(raw)) {
				if (!(name.endsWith("/") || isGitMetadata(name))) {
					if (!isSafePath(name)) {
						return Effect.fail(hostError());
					}
					entries.push([name, bytes]);
				}
			}

			return Effect.succeed(Object.fromEntries(entries));
		}),
	);

const isContainedIn =
	(checkoutRoot: WorkdirPath) =>
	([filepath]: readonly [string, Uint8Array]): boolean => {
		const target = resolve(checkoutRoot, filepath);
		const rel = relative(checkoutRoot, target);

		return !(rel.startsWith("..") || isAbsolute(rel));
	};

const writeSafeFile =
	(checkoutRoot: WorkdirPath) =>
	async ([filepath, bytes]: readonly [string, Uint8Array]): Promise<void> => {
		const target = resolve(checkoutRoot, filepath);

		await mkdir(dirname(target), { recursive: true });
		await writeFile(target, bytes);
	};

const writeArchiveFile = (path: WorkdirPath, archive: Archive): Promise<void> =>
	archive.readBytes((bytes) => writeFile(path, bytes));

const writeArchives = (
	sessionDir: WorkdirPath,
	[baseArchive, headArchive]: readonly [Archive, Archive],
): Effect.Effect<void, WorkdirFailed> =>
	Effect.tryPromise({
		try: async (): Promise<void> => {
			await mkdir(sessionDir, { recursive: true });
			await Promise.all([
				writeArchiveFile(join(sessionDir, BASE_ARCHIVE), baseArchive),
				writeArchiveFile(join(sessionDir, HEAD_ARCHIVE), headArchive),
			]);
		},
		catch: workdirFailed,
	});

const writeCheckout = (
	checkoutDir: WorkdirPath,
	headFiles: ExtractedFiles,
): Effect.Effect<void, HostError | WorkdirFailed> => {
	const checkoutRoot = resolve(checkoutDir);
	const entries = Object.entries(headFiles);

	if (!entries.every(isContainedIn(checkoutRoot))) {
		return Effect.fail(hostError());
	}

	return Effect.tryPromise({
		try: async (): Promise<void> => {
			await mkdir(checkoutRoot, { recursive: true });
			await Promise.all(entries.map(writeSafeFile(checkoutRoot)));
		},
		catch: workdirFailed,
	});
};

const persistUnpacked = (
	session: Session,
	archives: readonly [Archive, Archive],
	headFiles: ExtractedFiles,
): Effect.Effect<void, HostError | WorkdirFailed> =>
	Effect.all([encodeSessionDir(session), encodeCheckoutDir(session)]).pipe(
		Effect.flatMap(
			([sessionDir, checkoutDir]: readonly [WorkdirPath, WorkdirPath]) =>
				writeArchives(sessionDir, archives).pipe(
					Effect.flatMap(() => writeCheckout(checkoutDir, headFiles)),
				),
		),
	);

const unpackInto = (
	[url, baseArchive, headArchive]: readonly [TargetUrl, Archive, Archive],
	workdir: Workdir,
): Effect.Effect<Change, HostError | WorkdirFailed> =>
	Effect.all([
		decodeWorkdirSession(workdir),
		safeEntries(baseArchive),
		safeEntries(headArchive),
	]).pipe(
		Effect.flatMap(
			([session, baseFiles, headFiles]: readonly [
				Session,
				ExtractedFiles,
				ExtractedFiles,
			]) =>
				persistUnpacked(session, [baseArchive, headArchive], headFiles).pipe(
					Effect.flatMap(() => diffPages(baseFiles, headFiles)),
					Effect.map(
						(pages: readonly Page[]): Change =>
							decodeChange(url, session, pages),
					),
				),
		),
	);

const readSavedArchive = (
	filePath: WorkdirPath,
): Effect.Effect<ExtractedFiles, NoReview> =>
	Effect.tryPromise({
		try: async (): Promise<Archive> => decodeArchive(await readFile(filePath)),
		catch: noReview,
	}).pipe(
		Effect.flatMap((archive) =>
			safeEntries(archive).pipe(Effect.mapError(noReview)),
		),
	);

const readPagesIn = (
	directory: WorkdirPath,
): Effect.Effect<readonly Page[], NoReview> =>
	Effect.all([
		readSavedArchive(join(directory, BASE_ARCHIVE)),
		readSavedArchive(join(directory, HEAD_ARCHIVE)),
	]).pipe(
		Effect.flatMap(([baseFiles, headFiles]) =>
			diffPages(baseFiles, headFiles).pipe(Effect.mapError(noReview)),
		),
	);

const diskChangeUnpacker: ChangeUnpacker = {
	unpack: (
		packaged: PackagedChange,
		workdir: Workdir,
	): Effect.Effect<Change, HostError | WorkdirFailed> =>
		packaged
			.readArchives()
			.pipe(Effect.flatMap((pair) => unpackInto(pair, workdir))),
};

export { diskChangeUnpacker, readPagesIn };
