import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { Effect } from "effect";
import { unzipSync } from "fflate";
import type { Archive } from "../../domain/archive.ts";
import type { ChangeUnpacker } from "../../domain/change-unpacker.ts";
import { HostError, WorkdirFailed } from "../../domain/errors.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type { ValidatedWorkdir } from "../../domain/validated-workdir.ts";
import { diskWorkdir } from "../disk-workdir.ts";
import type { ExtractedFiles } from "./diff-pages.ts";

const BASE_ARCHIVE = "base.zip";
const REPO_DIR = "repo";

const isGitMetadata = (name: string): boolean =>
	name === ".git" || name.startsWith(".git/");

const isSafePath = (name: string): boolean =>
	!(
		name.length === 0 ||
		name.startsWith("/") ||
		name.includes("\\") ||
		name.includes("\0")
	);

const extractSafe = (
	bytes: Uint8Array,
): { readonly ok: boolean; readonly files: ExtractedFiles } => {
	const raw = Object.entries(unzipSync(bytes));
	const entries: [string, Uint8Array][] = [];
	for (const [name, content] of raw) {
		if (!(name.endsWith("/") || isGitMetadata(name))) {
			if (!isSafePath(name)) {
				return { ok: false, files: {} };
			}
			entries.push([name, content]);
		}
	}
	return { ok: true, files: Object.fromEntries(entries) };
};

const isContainedIn =
	(checkoutRoot: string) =>
	([filepath]: readonly [string, Uint8Array]): boolean => {
		const rel = relative(checkoutRoot, resolve(checkoutRoot, filepath));
		return !(rel.startsWith("..") || isAbsolute(rel));
	};

const writeSafeFile =
	(checkoutRoot: string) =>
	async ([filepath, bytes]: readonly [string, Uint8Array]): Promise<void> => {
		const target = resolve(checkoutRoot, filepath);
		await mkdir(dirname(target), { recursive: true });
		await writeFile(target, bytes);
	};

const validateEntries = (
	baseArchive: Archive,
	headArchive: Archive,
	checkoutRoot: string,
): Effect.Effect<readonly (readonly [string, Uint8Array])[], HostError> =>
	Effect.try(() => ({
		base: baseArchive.readBytes(extractSafe),
		head: headArchive.readBytes(extractSafe),
	})).pipe(
		Effect.mapError((err: Error): HostError => HostError.fromCause(err)),
		Effect.filterOrFail(
			({ base, head }) =>
				base.ok &&
				head.ok &&
				Object.entries(head.files).every(isContainedIn(checkoutRoot)),
			() => HostError.fromCause(new Error("invalid or unsafe archive entries")),
		),
		Effect.map(({ head }) => Object.entries(head.files)),
	);

const writeUnpacked = (
	[url, sessionDir]: readonly [TargetUrl, string],
	baseArchive: Archive,
	headEntries: readonly (readonly [string, Uint8Array])[],
): Effect.Effect<readonly [string, ValidatedWorkdir], WorkdirFailed> => {
	const checkoutRoot = resolve(join(sessionDir, REPO_DIR));
	return Effect.tryPromise(async () => {
		await mkdir(checkoutRoot, { recursive: true });
		await baseArchive.readBytes((bytes) =>
			writeFile(join(sessionDir, BASE_ARCHIVE), bytes),
		);
		await Promise.all(headEntries.map(writeSafeFile(checkoutRoot)));
	}).pipe(
		Effect.mapError(
			(err: Error): WorkdirFailed => WorkdirFailed.fromCause(err),
		),
		Effect.flatMap(() => diskWorkdir(sessionDir).ensure()),
		Effect.flatMap((validated: ValidatedWorkdir) =>
			validated
				.saveTarget(url)
				.pipe(
					Effect.map((): readonly [string, ValidatedWorkdir] => [
						sessionDir,
						validated,
					]),
				),
		),
	);
};

const unpackInto = (
	[url, baseArchive, headArchive]: readonly [TargetUrl, Archive, Archive],
	directory: string,
): Effect.Effect<
	readonly [string, ValidatedWorkdir],
	HostError | WorkdirFailed
> => {
	const sessionDir = join(directory, randomUUID());
	const checkoutRoot = resolve(join(sessionDir, REPO_DIR));
	return validateEntries(baseArchive, headArchive, checkoutRoot).pipe(
		Effect.flatMap((headEntries) =>
			writeUnpacked([url, sessionDir], baseArchive, headEntries),
		),
	);
};

const diskChangeUnpacker: ChangeUnpacker = {
	unpack: (
		packaged: PackagedChange,
		directory: string,
	): Effect.Effect<
		readonly [string, ValidatedWorkdir],
		HostError | WorkdirFailed
	> =>
		packaged
			.readArchives()
			.pipe(Effect.flatMap((pair) => unpackInto(pair, directory))),
};

export { diskChangeUnpacker };
