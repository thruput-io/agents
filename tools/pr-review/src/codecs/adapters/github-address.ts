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
import { TargetUrl } from "../../domain/target-url.ts";
import {
	type PullRequest,
	PullRequestState,
} from "../../generated/adapters/github/client.g.ts";

const GITHUB_PR =
	/^https?:\/\/github\.com\/(?<owner>[^/]+)\/(?<repo>[^/]+)\/pull\/(?<num>[1-9]\d*)(?:\/.*)?$/iu;
const DECIMAL_RADIX = 10;
const MAX_FILES = 100;
const MAX_ADDED = 2000;
const MAX_DIFF = 4000;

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

const decodePr = (
	pr: PullRequest,
): Effect.Effect<readonly [string, string], NotReviewable> => {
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

function decode(
	pr: PullRequest,
): Effect.Effect<readonly [string, string], NotReviewable>;
function decode(
	url: TargetUrl,
	fetchPr: Effect.Effect<PullRequest, Error>,
	fetchZips: (
		shas: readonly [string, string],
	) => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
): Effect.Effect<PackagedChange, NotReviewable>;
function decode(
	target: PullRequest | TargetUrl,
	prEffect?: Effect.Effect<PullRequest, Error>,
	zipFetcher?: (
		shas: readonly [string, string],
	) => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
): Effect.Effect<readonly [string, string] | PackagedChange, NotReviewable> {
	if (!(target instanceof TargetUrl)) {
		return decodePr(target);
	}
	if (prEffect !== undefined && zipFetcher !== undefined) {
		return prEffect.pipe(
			Effect.mapError((err: Error): HostError => HostError.adopt(err)),
			Effect.flatMap(decodePr),
			Effect.flatMap((shas) =>
				Archive.loadPair(target, () => zipFetcher(shas)),
			),
			Effect.map((triple) =>
				PackagedChange.of(triple[0], triple[1], triple[2]),
			),
		);
	}
	return Effect.fail(UnknownFormat);
}

export { decode, encode };
