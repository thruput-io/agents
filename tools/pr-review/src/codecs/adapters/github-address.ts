import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import {
	HostError,
	Refused,
	TooLarge,
	UnknownFormat,
} from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import { PackagedChange } from "../../domain/packaged-change.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import {
	type PullRequest,
	PullRequestState,
} from "../../generated/adapters/github/client.g.ts";

type BaseSha = PullRequest extends { base: { sha: infer S } } ? S : never;
type HeadSha = PullRequest extends { head: { sha: infer S } } ? S : never;

const GITHUB_PR =
	/^https?:\/\/github\.com\/(?<owner>[^/]+)\/(?<repo>[^/]+)\/pull\/(?<num>[1-9]\d*)(?:\/.*)?$/iu;
const DECIMAL_RADIX = 10;
const MAX_FILES = 100;
const MAX_ADDED = 2000;
const MAX_DIFF = 4000;

const hostError = (err: Error): HostError => HostError.fromCause(err);

const encode = (
	url: TargetUrl,
): Effect.Effect<readonly [string, string, number], UnknownFormat> =>
	Effect.try({
		try: () => new URL(url.address()),
		catch: () => UnknownFormat,
	}).pipe(
		Effect.flatMap((parsed) => {
			const groups = GITHUB_PR.exec(parsed.origin + parsed.pathname)?.groups;
			if (groups === undefined) {
				return Effect.fail(UnknownFormat);
			}
			const { owner, repo, num } = groups;
			if (!(owner && repo && num)) {
				return Effect.fail(UnknownFormat);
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
): Effect.Effect<readonly [BaseSha, HeadSha], NotReviewable> => {
	if (pr.state !== PullRequestState.open || pr.mergeable_state === "dirty") {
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
	fetched: Effect.Effect<PullRequest, Error>,
	load: (
		refs: readonly [BaseSha, HeadSha],
	) => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
): Effect.Effect<PackagedChange, NotReviewable> =>
	fetched.pipe(
		Effect.mapError(hostError),
		Effect.flatMap(checkReviewable),
		Effect.flatMap((refs) => Archive.loadPair(url, () => load(refs))),
		Effect.map(PackagedChange.fromPair),
	);

export { decode, encode };
