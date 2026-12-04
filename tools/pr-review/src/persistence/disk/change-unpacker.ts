import { mkdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { Effect } from "effect";
import { unzipSync } from "fflate";
import {
	decodeChange,
	decodeWorkdirSession,
	encodeCheckoutDir,
	hostError,
	workdirFailed,
} from "../../codecs/persistence/session-place.ts";
import type {
	Archive,
	Change,
	ChangeUnpacker,
	HostError,
	PackagedChange,
	Page,
	Session,
	TargetUrl,
	Workdir,
	WorkdirFailed,
} from "../../domain/index.ts";
import type { WorkdirPath } from "../../generated/persistence/stored-place.g.ts";
import { diffPages, type ExtractedFiles } from "./diff-pages.ts";

const isGitMetadata = (entryName: string): boolean =>
	entryName === ".git" || entryName.startsWith(".git/");

const isSafePath = (entryName: string): boolean => {
	if (
		entryName.length === 0 ||
		entryName.startsWith("/") ||
		entryName.includes("\\") ||
		entryName.includes("\0")
	) {
		return false;
	}

	return !entryName.split("/").includes("..");
};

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
				encodeCheckoutDir(session).pipe(
					Effect.flatMap((checkoutDir: WorkdirPath) =>
						writeCheckout(checkoutDir, headFiles),
					),
					Effect.flatMap(() => diffPages(baseFiles, headFiles)),
					Effect.map(
						(pages: readonly Page[]): Change =>
							decodeChange(url, session, pages),
					),
				),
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

export { diskChangeUnpacker };
