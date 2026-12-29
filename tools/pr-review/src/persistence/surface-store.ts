import fs from "node:fs";
import { resolve } from "node:path";
import { Effect } from "effect";
import git, {
	TREE as treeWalker,
	type WalkerEntry,
	type WalkerMap,
} from "isomorphic-git";
import checkout from "../../schemas/checkout.json" with { type: "json" };
import type { DirectoryPath } from "../domain/directory-path.ts";
import { HostError, NotValid } from "../domain/errors.ts";
import type { PackagedChange } from "../domain/packaged-change.ts";
import type { ChangePersistence } from "../domain/persistance.ts";
import type { Session } from "../domain/session.ts";
import { Surface } from "../domain/surface.ts";
import type { FileAnchor, SurfaceFile } from "../generated/domain/domain.g.ts";
import { initializeContext } from "./context-store.ts";
import { DiffSpan, FileSurfaceAssembler } from "./file-surface-diff.ts";
import { initializeThreads } from "./thread-store.ts";
import { UnpackedChange } from "./unpacked-change.ts";

const openBlob = async (
	repo: DirectoryPath,
	entry: WalkerEntry | null | undefined,
): Promise<Response> => {
	if (!entry || (await entry.type()) !== checkout.blobType) {
		return new Response(checkout.emptyText);
	}
	const dir = repo.format((rawPath) => resolve(rawPath));
	const oid = await entry.oid();
	return new Response((await git.readBlob({ fs, dir, oid })).blob);
};

const diffEntry = async (
	repo: DirectoryPath,
	loc: FileAnchor,
	entries: readonly (WalkerEntry | null)[],
): Promise<readonly SurfaceFile[] | undefined> => {
	const [baseEntry, headEntry] = entries;
	if (!headEntry || (await headEntry.type()) !== checkout.blobType) {
		return;
	}
	if (
		baseEntry &&
		(await baseEntry.type()) === checkout.blobType &&
		(await baseEntry.oid()) === (await headEntry.oid())
	) {
		return [];
	}
	const spans = await DiffSpan.between(
		await openBlob(repo, baseEntry),
		await openBlob(repo, headEntry),
	);
	return FileSurfaceAssembler.assemble(loc, spans);
};

const walkCheckoutSurface = async (session: Session): Promise<Surface> => {
	const repoDir = session.directory().child(checkout.repoDir);
	const dir = repoDir.format((rawPath) => resolve(rawPath));
	await git.resolveRef({ fs, dir, ref: checkout.headRef });
	const trees = [checkout.baseRef, checkout.headRef].map((ref) =>
		treeWalker({ ref }),
	);
	const map: WalkerMap = Object.freeze((filepath, entries) =>
		diffEntry(repoDir, { file: filepath }, entries),
	);
	const groups: readonly (readonly SurfaceFile[])[] = await git.walk({
		fs,
		dir,
		trees,
		map,
	});
	return Surface.of(groups.flat());
};

const writeCheckout = async (
	session: Session,
	change: PackagedChange,
	unpacked: UnpackedChange,
): Promise<void> => {
	await unpacked.commitToRepo(session.directory().child(checkout.repoDir));
	await Promise.all([
		initializeContext(session),
		initializeThreads(session, change),
	]);
};

const surfaceStore: ChangePersistence = {
	read: (session: Session): Effect.Effect<Surface, NotValid> =>
		Effect.tryPromise(() => walkCheckoutSurface(session)).pipe(
			Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		),
	write: (
		session: Session,
		change: PackagedChange,
	): Effect.Effect<Session, HostError> =>
		UnpackedChange.unpack(
			session.directory().child(checkout.repoDir),
			change,
		).pipe(
			Effect.flatMap((unpacked) =>
				Effect.tryPromise(() => writeCheckout(session, change, unpacked)).pipe(
					Effect.mapError((err: Error): HostError => HostError.adopt(err)),
				),
			),
			Effect.as(session),
		),
};

export { surfaceStore };
