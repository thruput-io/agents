import { EOL } from "node:os";
import type { Writable } from "node:stream";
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
	private readonly output: Writable;
	private readonly encodeGitUrl: typeof encode;

	private constructor(client: GitClient, output: Writable) {
		this.client = client;
		this.output = output;
		this.encodeGitUrl = encode;
		Object.freeze(this);
	}

	applyThreadOperation(
		operation: ThreadOperation,
		session: Session,
	): Effect.Effect<ThreadOperation, HostError | UnknownFormat> {
		return Effect.andThen(
			this.encodeGitUrl(session.targetUrl()),
			operation.unsupported(),
		);
	}

	static create(client: GitClient, output: Writable): GitHost {
		return new GitHost(client, output);
	}

	canHandle(url: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> {
		return this.encodeGitUrl(url).pipe(Effect.as(url));
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return this.encodeGitUrl(url).pipe(
			Effect.flatMap((target) =>
				decode(
					url,
					() => this.client.checkRepo(target[0], target[1]),
					() => this.client.zipRange(target[0], target[1]),
				),
			),
		);
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		return decode(
			this.encodeGitUrl(session.targetUrl()).pipe(
				Effect.map((): Review => {
					this.output.write(JSON.stringify(serializeReview(review)) + EOL);
					return review;
				}),
			),
		);
	}
}

export { GitHost };
