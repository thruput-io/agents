import fs from "node:fs";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { Effect } from "effect";
import git, {
	TREE as treeWalker,
	type WalkerEntry,
	type WalkerMap,
} from "isomorphic-git";
import checkout from "../../schemas/checkout.json" with { type: "json" };
import type { ContextSelection } from "../domain/context-selection.ts";
import type { DirectoryPath } from "../domain/directory-path.ts";
import { HostError, NotValid } from "../domain/errors.ts";
import type { FullContext } from "../domain/full-context.ts";
import type { PackagedChange } from "../domain/packaged-change.ts";
import type { Session } from "../domain/session.ts";
import { Surface } from "../domain/surface.ts";
import type { FileAnchor, SurfaceFile } from "../generated/domain/domain.g.ts";
import { contextStore, initializeContext } from "./context-store.ts";
import { DiffSpan, FileSurfaceAssembler } from "./file-surface-diff.ts";
import { initializeThreads } from "./thread-store.ts";
import { UnpackedChange } from "./unpacked-change.ts";

type Dir = DirectoryPath;
type FileGroups = readonly (readonly SurfaceFile[])[];

interface GitCheckoutRepo {
	readonly write: (change: PackagedChange) => Effect.Effect<void, HostError>;
	readonly readSurface: () => Promise<Surface>;
}

const openBlob = async (repo: Dir, entry: WalkerEntry): Promise<Response> => {
	const dir = repo.format((rawPath) => resolve(rawPath));
	const oid = await entry.oid();
	return new Response((await git.readBlob({ fs, dir, oid })).blob);
};

const diffWalkedEntry = async (
	dir: Dir,
	loc: FileAnchor,
	entries: readonly (WalkerEntry | null)[],
): Promise<readonly SurfaceFile[] | undefined> => {
	const [baseEntry, headEntry] = entries;
	if (!headEntry || (await headEntry.type()) !== checkout.blobType) {
		return;
	}
	if (!baseEntry || (await baseEntry.type()) !== checkout.blobType) {
		const spans = await DiffSpan.between(
			new Response(checkout.emptyText),
			await openBlob(dir, headEntry),
		);
		return FileSurfaceAssembler.assemble(loc, spans);
	}
	if ((await baseEntry.oid()) === (await headEntry.oid())) {
		return [];
	}
	const [base, head] = await Promise.all([
		openBlob(dir, baseEntry),
		openBlob(dir, headEntry),
	]);
	return FileSurfaceAssembler.assemble(loc, await DiffSpan.between(base, head));
};

const initRepo = async (repo: Dir, change: UnpackedChange): Promise<void> => {
	const dir = repo.format((rawPath) => resolve(rawPath));
	const { author, baseBranch, headBranch } = checkout;
	await mkdir(dir, { recursive: true });
	await git.init({ fs, dir, defaultBranch: baseBranch });
	await change.stageBase(repo);
	await git.commit({ fs, dir, message: baseBranch, author });
	await change.commitPriorIfPresent(repo);
	await git.branch({ fs, dir, ref: headBranch, checkout: true });
	await change.transitionToHead(repo);
	await git.commit({ fs, dir, message: headBranch, author });
};

const gitCheckoutRepoAt = (repoDir: Dir): GitCheckoutRepo =>
	Object.freeze({
		write: (change: PackagedChange): Effect.Effect<void, HostError> =>
			UnpackedChange.unpack(repoDir, change).pipe(
				Effect.flatMap((unpacked) =>
					Effect.tryPromise(() => initRepo(repoDir, unpacked)).pipe(
						Effect.mapError((err: Error): HostError => HostError.adopt(err)),
					),
				),
			),
		async readSurface(): Promise<Surface> {
			const dir = repoDir.format((rawPath) => resolve(rawPath));
			await git.resolveRef({ fs, dir, ref: checkout.headRef });
			const { baseRef, headRef } = checkout;
			const trees = [baseRef, headRef].map((ref) => treeWalker({ ref }));
			const map: WalkerMap = Object.freeze((filepath, entries) =>
				diffWalkedEntry(repoDir, { file: filepath }, entries),
			);
			const groups: FileGroups = await git.walk({ fs, dir, trees, map });
			return Surface.of(groups.flat());
		},
	});

class SessionCheckout {
	private readonly session: Session;
	private readonly repo: GitCheckoutRepo;
	private constructor(session: Session, repo: GitCheckoutRepo) {
		this.session = session;
		this.repo = repo;
		Object.freeze(this);
	}
	static forSession(session: Session): SessionCheckout {
		const repoDir = session.directory().child(checkout.repoDir);
		return new SessionCheckout(session, gitCheckoutRepoAt(repoDir));
	}
	write(change: PackagedChange): Effect.Effect<Session, HostError> {
		return this.repo.write(change).pipe(
			Effect.flatMap(() =>
				Effect.tryPromise(() =>
					Promise.all([
						initializeContext(this.session),
						initializeThreads(this.session, change),
					]),
				).pipe(
					Effect.mapError((err: Error): HostError => HostError.adopt(err)),
				),
			),
			Effect.as(this.session),
		);
	}
	read(): Effect.Effect<Surface, NotValid> {
		return Effect.tryPromise(() => this.repo.readSurface()).pipe(
			Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		);
	}
	readContext(): Effect.Effect<FullContext, NotValid> {
		return contextStore.read(this.session);
	}
	writeContext(
		selection: ContextSelection,
	): Effect.Effect<FullContext, NotValid> {
		return contextStore.write(this.session, selection);
	}
}

export { SessionCheckout };
