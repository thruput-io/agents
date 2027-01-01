import { Effect } from "effect";
import {
	type LineTarget,
	ReviewTemplates,
} from "../../adapters/shared/review-templates.ts";
import { Archive } from "../../domain/archive.ts";
import { HostError, type UnknownFormat } from "../../domain/errors.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import { PriorReview } from "../../domain/prior-review.ts";
import type { Review } from "../../domain/review.ts";
import { ReviewThreads } from "../../domain/review-threads.ts";
import {
	type PullRequest,
	type PullsCreateReviewBody,
	type PullsCreateReviewBodyCommentsItem,
	PullsCreateReviewBodyEvent,
} from "../../generated/adapters/github/client.g.ts";
import type {
	GitHubText,
	GitHubThreadNode,
	PullRequestThreadsQuery,
} from "../../generated/adapters/github/graphql.ts";
import {
	DeveloperRole,
	type LedgerAnchor,
	type PendingThreadRecord,
	PendingThreadStatus,
	RevisitStage,
	type ThreadComment,
} from "../../generated/domain/domain.g.ts";

class GitHubReview {
	private readonly adopt: (err: Error | HostError | UnknownFormat) => HostError;
	private readonly toThreads: typeof GitHubReview.extractThreads;

	private constructor() {
		this.adopt = (err: Error | HostError | UnknownFormat): HostError =>
			HostError.adopt(err);
		this.toThreads = GitHubReview.extractThreads;
		Object.freeze(this);
	}

	private static revisitFor(comments: readonly ThreadComment[]): RevisitStage {
		const cap = 2;
		const rev = DeveloperRole.enum.reviewer;
		if (comments.filter((c) => c.author === rev).length >= cap) {
			return RevisitStage.enum.reopenCapped;
		}
		return RevisitStage.enum.firstRevisit;
	}

	private static anchorFor(node: GitHubThreadNode): LedgerAnchor {
		if (typeof node.line === "number" && node.line >= 1) {
			return Object.freeze({ file: node.path, line: node.line });
		}
		if (typeof node.originalLine === "number" && node.originalLine >= 1) {
			return Object.freeze({ file: node.path, line: node.originalLine });
		}
		return Object.freeze({ file: node.path });
	}

	private static parseRuleId(comments: readonly ThreadComment[]): GitHubText {
		const line = comments.at(0)?.body.split("\n", 1).at(0);
		if (line === undefined || !line.startsWith("**[")) {
			return "";
		}
		const mid = line.indexOf("](", "**[".length);
		if (mid < 0 || !line.includes(")**", mid + "](".length + 1)) {
			return "";
		}
		return line.slice("**[".length, mid).trim();
	}

	private static decodeComments(
		node: GitHubThreadNode,
		query: PullRequestThreadsQuery,
	): ThreadComment[] {
		const items = node.comments.nodes;
		if (!items) {
			return [];
		}
		const prAuthor = query.repository?.pullRequest?.author?.login;
		return items.flatMap((item) => {
			if (!item || item.body.length === 0) {
				return [];
			}
			const login = item.author?.login;
			let role: DeveloperRole = DeveloperRole.enum.thirdDeveloper;
			if (login === query.viewer.login) {
				role = DeveloperRole.enum.reviewer;
			} else if (prAuthor && login === prAuthor) {
				role = DeveloperRole.enum.author;
			}
			return [Object.freeze({ author: role, body: item.body })];
		});
	}

	private static decodeThread(
		node: GitHubThreadNode,
		query: PullRequestThreadsQuery,
	): PendingThreadRecord[] {
		const comments = GitHubReview.decodeComments(node, query);
		const ruleId = GitHubReview.parseRuleId(comments);
		if (ruleId.length === 0) {
			return [];
		}
		let status: PendingThreadStatus = PendingThreadStatus.enum.open;
		if (node.isResolved) {
			status = PendingThreadStatus.enum.authorClosed;
		}
		const anchor = GitHubReview.anchorFor(node);
		const revisit = GitHubReview.revisitFor(comments);
		return [
			Object.freeze({ status, id: node.id, ruleId, anchor, revisit, comments }),
		];
	}

	private static extractThreads(query: PullRequestThreadsQuery): ReviewThreads {
		const nodes = query.repository?.pullRequest?.reviewThreads?.nodes;
		if (!nodes) {
			return ReviewThreads.empty();
		}
		const threads = nodes.flatMap((n) => {
			const done = n?.isResolved && n.resolvedBy?.login === query.viewer.login;
			if (!n || n.id.length === 0 || done) {
				return [];
			}
			return GitHubReview.decodeThread(n, query);
		});
		return ReviewThreads.of({ threads });
	}

	static decoder(): GitHubReview {
		return new GitHubReview();
	}

	static buildBody(
		rawPull: PullRequest,
		review: Review,
	): Effect.Effect<PullsCreateReviewBody, HostError> {
		const commitIdKey = "commit_id";
		const comments: PullsCreateReviewBodyCommentsItem[] = [];
		const fileFindings: GitHubText[] = [];
		const counts = ReviewTemplates.scan(review, [
			(t: LineTarget, id: GitHubText, desc: GitHubText): void => {
				const body = ReviewTemplates.finding(id, desc);
				comments.push({ path: t.file, line: t.line, side: "RIGHT", body });
			},
			(file: GitHubText, id: GitHubText, desc: GitHubText): void => {
				fileFindings.push(ReviewTemplates.fileFinding(file, id, desc));
			},
			(row: object): object => row,
		]);
		let event: PullsCreateReviewBodyEvent = PullsCreateReviewBodyEvent.APPROVE;
		if (comments.length > 0 || fileFindings.length > 0) {
			event = PullsCreateReviewBodyEvent.REQUEST_CHANGES;
		}
		const { sha } = rawPull.head;
		const body = ReviewTemplates.githubSummary(sha, counts, fileFindings);
		return Effect.succeed({ [commitIdKey]: sha, event, body, comments });
	}

	adoptReview(
		effect: Effect.Effect<Review, Error | HostError | UnknownFormat>,
	): Effect.Effect<Review, HostError> {
		return Effect.mapError(effect, this.adopt);
	}

	adoptThreads(
		effect: Effect.Effect<PullRequestThreadsQuery, Error>,
	): Effect.Effect<PullRequestThreadsQuery, HostError> {
		return Effect.mapError(effect, this.adopt);
	}

	priorThreads(query: PullRequestThreadsQuery): ReviewThreads {
		return this.toThreads(query);
	}

	withPrior(
		change: PackagedChange,
		priorZip: Effect.Effect<Uint8Array, Error>,
		threads: ReviewThreads,
	): Effect.Effect<PackagedChange, HostError> {
		const attach = (b: Uint8Array): PackagedChange =>
			change.withPrior(PriorReview.of(Archive.of(b), threads));
		return Effect.map(Effect.mapError(priorZip, this.adopt), attach);
	}
}

Object.freeze(GitHubReview);

const encode = (
	rawPull: PullRequest,
	review: Review,
): Effect.Effect<PullsCreateReviewBody, HostError> =>
	GitHubReview.buildBody(rawPull, review);

const decode: GitHubReview = GitHubReview.decoder();

export { decode, encode };
