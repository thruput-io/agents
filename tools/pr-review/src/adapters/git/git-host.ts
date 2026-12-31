import { EOL } from "node:os";
import { Effect } from "effect";
import { decode, encode } from "../../codecs/adapters/git-address.ts";
import type {
	Description,
	Host,
	HostError,
	NotReviewable,
	PackagedChange,
	Review,
	RuleId,
	Session,
	TargetUrl,
	ThreadOperation,
	UnknownFormat,
	ValidAnchor,
	VerdictTarget,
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

const applyLocalGitThread = (
	operation: ThreadOperation,
): Effect.Effect<ThreadOperation, HostError> => operation.unsupported();

type AnchorCases = Parameters<ValidAnchor["classify"]>[0];
type FileTarget = Parameters<AnchorCases["file"]>[0];
type LineTarget = Parameters<AnchorCases["line"]>[0];

const serializeAnchor = (anchor: ValidAnchor): object =>
	anchor.classify<object>({
		file: (fa: FileTarget): object =>
			fa.format((a: { readonly file: string }): object => ({ file: a.file })),
		line: (la: LineTarget): object =>
			la.format(
				(a: { readonly file: string; readonly line: number }): object => ({
					file: a.file,
					line: a.line,
				}),
			),
	});

const serializeReview = (review: Review): readonly object[] => {
	const serialized: object[] = [];
	const pushStatus =
		(type: "clean" | "notApplicable") =>
		(id: string): void => {
			serialized.push({ ruleId: id, type });
		};
	const recorder: VerdictTarget = {
		clean: (ruleId: RuleId): void => ruleId.format(pushStatus("clean")),
		notApplicable: (ruleId: RuleId): void =>
			ruleId.format(pushStatus("notApplicable")),
		violation: (
			ruleId: RuleId,
			anchor: ValidAnchor,
			description: Description,
		): void => {
			ruleId.format((id: string): void => {
				description.format((desc: string): void => {
					serialized.push({
						ruleId: id,
						type: "violation",
						anchor: serializeAnchor(anchor),
						description: desc,
					});
				});
			});
		},
	};
	for (const verdict of review.verdicts()) {
		verdict.deliverTo(recorder);
	}
	return serialized;
};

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
	readonly applyThreadOperation = applyLocalGitThread;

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
					this.output.write(JSON.stringify(serializeReview(review)) + EOL);
					return review;
				}),
			),
		);
	}
}

export { GitHost };
