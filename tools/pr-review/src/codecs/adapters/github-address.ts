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
	pullsGet,
} from "../../generated/adapters/github/client.g.ts";
import {
	PullsGetResponse,
	PullsListReviewsResponse,
} from "../../generated/adapters/github/github.g.ts";

const PULL_PATH =
	/^\/(?<owner>[^/]+)\/(?<repo>[^/]+)\/pull\/(?<pullNumber>[1-9]\d*)(?:\/.*)?$/u;
const MAX_FILES = 50;
const MAX_ADDED = 1500;
const MAX_DIFF = 3000;

const hostError = (): HostError => HostError;
const unknownFormat = (): UnknownFormat => UnknownFormat;

const isAllowedOrigin = (
	parsed: URL,
	configuredApiUrl: string | undefined,
): boolean => {
	if (parsed.protocol === "https:" && parsed.hostname === "github.com") {
		return true;
	}

	return (
		configuredApiUrl !== undefined &&
		parsed.origin === new URL(configuredApiUrl).origin
	);
};

const encode = (
	url: TargetUrl,
	configuredApiUrl: string | undefined,
): Effect.Effect<
	readonly [
		Parameters<typeof pullsGet>[0],
		Parameters<typeof pullsGet>[1],
		Parameters<typeof pullsGet>[2],
	],
	UnknownFormat
> =>
	Effect.try({
		try: () => new URL(url.address()),
		catch: unknownFormat,
	}).pipe(
		Effect.filterOrFail(
			(parsed) => isAllowedOrigin(parsed, configuredApiUrl),
			unknownFormat,
		),
		Effect.flatMap((parsed) => {
			const groups = PULL_PATH.exec(parsed.pathname)?.groups;

			if (groups === undefined) {
				return Effect.fail(UnknownFormat);
			}

			const { owner, repo, pullNumber } = groups;

			if (
				owner === undefined ||
				repo === undefined ||
				pullNumber === undefined
			) {
				return Effect.fail(UnknownFormat);
			}

			return Effect.succeed([owner, repo, Number(pullNumber)] as const);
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
			Effect.try({
				try: () =>
					[
						PullsGetResponse.decode(rawPull),
						PullsListReviewsResponse.decode([...rawReviews]),
					] as const,
				catch: hostError,
			}),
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
