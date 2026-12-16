import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import { CommitRange } from "../../domain/commit-range.ts";
import { CommitSha } from "../../domain/commit-sha.ts";
import {
	HostError,
	Refused,
	TooLarge,
	UnknownFormat,
} from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type { PullRequest } from "../../generated/adapters/github/client.g.ts";
import { PullsGetResponse } from "../../generated/adapters/github/github.g.ts";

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
): Effect.Effect<CommitRange, NotReviewable> => {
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
	return Effect.succeed(
		CommitRange.of(CommitSha.of(pr.base.sha), CommitSha.of(pr.head.sha)),
	);
};

const decode = (
	url: TargetUrl,
	fetched: Effect.Effect<PullRequest, Error>,
	load: (
		refs: CommitRange,
	) => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
): Effect.Effect<PackagedChange, NotReviewable> =>
	fetched.pipe(
		Effect.mapError(hostError),
		Effect.flatMap((rawPull) =>
			Effect.try(() => PullsGetResponse.decode(rawPull)).pipe(
				Effect.mapError(hostError),
			),
		),
		Effect.flatMap(checkReviewable),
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
