import { EOL } from "node:os";
import { Effect } from "effect";
import { decode, encode } from "../../codecs/adapters/git-address.ts";
import type {
	Host,
	HostError,
	NotReviewable,
	PackagedChange,
	Review,
	Session,
	TargetUrl,
	UnknownFormat,
} from "../../domain/index.ts";
import type { RefName, RepoDir } from "./git-tree.ts";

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

const canHandleLocalGit = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encode(url).pipe(Effect.map((): TargetUrl => url));

class GitHost implements Host {
	private readonly client: GitClient;
	private readonly output: NodeJS.WritableStream;

	private constructor(client: GitClient, output: NodeJS.WritableStream) {
		this.client = client;
		this.output = output;
		Object.freeze(this);
	}

	static create(client: GitClient, output: NodeJS.WritableStream): GitHost {
		return new GitHost(client, output);
	}

	readonly canHandle = canHandleLocalGit;

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return encode(url).pipe(
			Effect.flatMap(([repoPath, refs]) =>
				decode(
					url,
					() => this.client.checkRepo(repoPath, refs),
					() => this.client.zipRange(repoPath, refs),
				),
			),
		);
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		return decode(
			encode(session.targetUrl()).pipe(
				Effect.map((): Review => {
					const serialized: object[] = [];
					for (const verdict of review.verdicts()) {
						serialized.push(verdict.format((data) => data));
					}
					this.output.write(JSON.stringify(serialized) + EOL);
					return review;
				}),
			),
		);
	}
}

export { GitHost };
