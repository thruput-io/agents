import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import {
	AlreadyReviewed,
	HostError,
	Refused,
	TooLarge,
	UnknownFormat,
} from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type {
	PullRequest,
	PullRequestReview,
} from "../../generated/adapters/github/client.g.ts";
import {
	PullsGetResponse,
	PullsListReviewsResponse,
} from "../../generated/adapters/github/github.g.ts";

const GITHUB_HOST = "github.com";
const PR_PATH =
	/^\/(?<owner>[^/]+)\/(?<repo>[^/]+)\/pull\/(?<num>[1-9]\d*)(?:\/.*)?$/u;
const DECIMAL_RADIX = 10;
const MAX_FILES = 100;
const MAX_ADDED = 2000;
const MAX_DIFF = 4000;

const unknownFormat = (): UnknownFormat => UnknownFormat;
const hostError = (err: Error): HostError => HostError.fromCause(err);

const encode = (
	url: TargetUrl,
): Effect.Effect<readonly [string, string, number], UnknownFormat> =>
	Effect.try({
		try: () => new URL(url.address()),
		catch: unknownFormat,
	}).pipe(
		Effect.filterOrFail(
			(parsed) =>
				(parsed.protocol === "https:" || parsed.protocol === "http:") &&
				parsed.hostname.toLowerCase() === GITHUB_HOST,
			unknownFormat,
		),
		Effect.flatMap((parsed) =>
			Effect.fromNullishOr(PR_PATH.exec(parsed.pathname)?.groups).pipe(
				Effect.mapError(unknownFormat),
			),
		),
		Effect.flatMap((groups: Record<string, string | undefined>) => {
			const { owner, repo, num } = groups;
			if (owner === undefined || repo === undefined || num === undefined) {
				return Effect.fail(unknownFormat());
			}
			return Effect.succeed([
				owner,
				repo,
				Number.parseInt(num, DECIMAL_RADIX),
			] as const);
		}),
	);

const checkReviewable = (
	pr: PullRequest,
	reviews: readonly PullRequestReview[],
): Effect.Effect<readonly [string, string], NotReviewable> => {
	const reviewed = reviews.some(
		(review) =>
			review.commit_id === pr.head.sha &&
			review.state !== "DISMISSED" &&
			review.body.startsWith("**Verdict:"),
	);
	if (reviewed) {
		return Effect.fail(AlreadyReviewed);
	}
	if (pr.state !== "open" || pr.mergeable_state === "dirty") {
		return Effect.fail(Refused);
	}
	const changed = pr.additions + pr.deletions;
	if (
		pr.changed_files > MAX_FILES ||
		pr.additions > MAX_ADDED ||
		changed > MAX_DIFF
	) {
		return Effect.fail(TooLarge);
	}
	return Effect.succeed([pr.base.sha, pr.head.sha] as const);
};

const decode = (
	url: TargetUrl,
	fetched: Effect.Effect<
		readonly [PullRequest, readonly PullRequestReview[]],
		Error
	>,
	load: (
		refs: readonly [string, string],
	) => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
): Effect.Effect<PackagedChange, NotReviewable> =>
	fetched.pipe(
		Effect.mapError(hostError),
		Effect.flatMap(([rawPull, rawReviews]) =>
			Effect.try(
				() =>
					[
						PullsGetResponse.decode(rawPull),
						PullsListReviewsResponse.decode([...rawReviews]),
					] as const,
			).pipe(Effect.mapError(hostError)),
		),
		Effect.flatMap(([pr, reviews]) => checkReviewable(pr, reviews)),
		Effect.map(
			(refs): PackagedChange => ({
				readArchives: (): Effect.Effect<
					readonly [TargetUrl, Archive, Archive],
					HostError
				> =>
					load(refs).pipe(
						Effect.mapError(hostError),
						Effect.map(([baseZip, headZip]) => [
							url,
							Archive.of(baseZip),
							Archive.of(headZip),
						]),
					),
			}),
		),
	);

export { decode, encode };
