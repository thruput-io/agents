import { Effect } from "effect";
import {
	decodeArchive,
	encodeGitRefs,
	encodeGitRepoPath,
	hostError,
} from "../../codecs/adapters/git-address.ts";
import type {
	Archive,
	Host,
	HostError,
	NotReviewable,
	Outcome,
	PackagedChange,
	TargetUrl,
	UnknownFormat,
} from "../../domain/index.ts";
import {
	checkLocalRepo,
	type RefName,
	type RepoDir,
	zipLocalRepoRange,
} from "./git-tree.ts";

interface GitClient {
	readonly checkRepo: (
		repoPath: RepoDir,
		refs: readonly [RefName, RefName],
	) => Promise<void>;
	readonly zipRange: (
		repoPath: RepoDir,
		refs: readonly [RefName, RefName],
	) => Promise<readonly [Uint8Array, Uint8Array]>;
}

const defaultClient: GitClient = {
	checkRepo: checkLocalRepo,
	zipRange: zipLocalRepoRange,
};

class GitHost implements Host {
	private readonly client: GitClient;
	private readonly fallback: Host;
	private readonly encodeRepo = encodeGitRepoPath;

	private constructor(client: GitClient, fallback: Host) {
		this.client = client;
		this.fallback = fallback;
		Object.freeze(this);
	}

	static create(fallback: Host): GitHost {
		return new GitHost(defaultClient, fallback);
	}

	static over(client: GitClient, fallback: Host): GitHost {
		return new GitHost(client, fallback);
	}

	canHandle(url: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> {
		return this.encodeRepo(url).pipe(Effect.map((): TargetUrl => url));
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return Effect.all({
			repoPath: this.encodeRepo(url),
			refs: encodeGitRefs(url),
		}).pipe(
			Effect.flatMap(({ repoPath, refs }) =>
				Effect.tryPromise({
					try: () => this.client.checkRepo(repoPath, refs),
					catch: hostError,
				}).pipe(
					Effect.map((): PackagedChange => this.packaged(url, repoPath, refs)),
				),
			),
		);
	}

	postReport(
		url: TargetUrl,
		outcome: Outcome,
	): Effect.Effect<Outcome, HostError> {
		return this.fallback.postReport(url, outcome);
	}

	private packaged(
		url: TargetUrl,
		repoPath: RepoDir,
		refs: readonly [RefName, RefName],
	): PackagedChange {
		return {
			readArchives: (): Effect.Effect<
				readonly [TargetUrl, Archive, Archive],
				HostError
			> =>
				Effect.tryPromise({
					try: () => this.client.zipRange(repoPath, refs),
					catch: hostError,
				}).pipe(
					Effect.map(
						([baseZip, headZip]: readonly [Uint8Array, Uint8Array]): readonly [
							TargetUrl,
							Archive,
							Archive,
						] => [url, decodeArchive(baseZip), decodeArchive(headZip)],
					),
				),
		};
	}
}

export { GitHost };
