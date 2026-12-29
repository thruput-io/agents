import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import { HostError, Refused, UnknownFormat } from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import { PackagedChange } from "../../domain/packaged-change.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import {
	type GitCommitRef,
	type GitPullRequest,
	GitPullRequestMergeStatus,
	GitPullRequestStatus,
} from "../../generated/adapters/azure/client.g.ts";

const DEV_AZURE_ORIGIN = /^https?:\/\/dev\.azure\.com$/iu;
const PR_PATH =
	/^\/(?<org>[^/]+)\/(?<project>[^/]+)\/_git\/(?<repo>[^/]+)\/pullrequest\/(?<pr>[1-9]\d*)(?:\/.*)?$/u;
const DECIMAL_RADIX = 10;

const unknownFormat = (): UnknownFormat => UnknownFormat;

const decodeSegment = (raw: string): Effect.Effect<string, UnknownFormat> =>
	Effect.try({
		try: () => decodeURIComponent(raw),
		catch: unknownFormat,
	}).pipe(Effect.filterOrFail((value) => value.length > 0, unknownFormat));

const decodeGroups = (
	groups: Record<string, string | undefined>,
): Effect.Effect<readonly [string, string, string, number], UnknownFormat> => {
	const { org, project, repo, pr } = groups;
	if (!(org && project && repo && pr)) {
		return Effect.fail(unknownFormat());
	}
	const pullRequestId = Number.parseInt(pr, DECIMAL_RADIX);
	return Effect.all([
		decodeSegment(org),
		decodeSegment(project),
		decodeSegment(repo),
	]).pipe(
		Effect.map(([o, p, r]): readonly [string, string, string, number] => [
			o,
			p,
			r,
			pullRequestId,
		]),
	);
};

const encode = (
	url: TargetUrl,
): Effect.Effect<readonly [string, string, string, number], UnknownFormat> =>
	Effect.try({
		try: () => new URL(url.address()),
		catch: unknownFormat,
	}).pipe(
		Effect.filterOrFail(
			(parsed) => DEV_AZURE_ORIGIN.test(parsed.origin),
			unknownFormat,
		),
		Effect.flatMap((parsed) =>
			Effect.fromNullishOr(PR_PATH.exec(parsed.pathname)?.groups).pipe(
				Effect.mapError(unknownFormat),
			),
		),
		Effect.flatMap(decodeGroups),
	);

const decodePr = (
	pr: GitPullRequest,
): Effect.Effect<readonly [GitCommitRef, GitCommitRef], NotReviewable> => {
	const headCommit = pr.lastMergeSourceCommit;
	const baseCommit = pr.lastMergeTargetCommit;
	if (!(headCommit?.commitId && baseCommit?.commitId)) {
		return Effect.fail(
			HostError.fromCause(new Error("pull request missing commit SHAs")),
		);
	}
	if (
		pr.status !== GitPullRequestStatus.active ||
		pr.mergeStatus === GitPullRequestMergeStatus.conflicts
	) {
		return Effect.fail(Refused);
	}
	return Effect.succeed([baseCommit, headCommit] as const);
};

function decode(
	pr: GitPullRequest,
): Effect.Effect<readonly [GitCommitRef, GitCommitRef], NotReviewable>;
function decode(
	url: TargetUrl,
	fetchPr: Effect.Effect<GitPullRequest, Error>,
	fetchZips: (
		commits: readonly [GitCommitRef, GitCommitRef],
	) => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
): Effect.Effect<PackagedChange, NotReviewable>;
function decode(
	first: GitPullRequest | TargetUrl,
	fetchPr?: Effect.Effect<GitPullRequest, Error>,
	fetchZips?: (
		commits: readonly [GitCommitRef, GitCommitRef],
	) => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
): Effect.Effect<
	readonly [GitCommitRef, GitCommitRef] | PackagedChange,
	NotReviewable
> {
	if (
		first instanceof TargetUrl &&
		fetchPr !== undefined &&
		fetchZips !== undefined
	) {
		return fetchPr.pipe(
			Effect.mapError((err: Error): HostError => HostError.adopt(err)),
			Effect.flatMap(decodePr),
			Effect.flatMap((shas) => Archive.loadPair(first, () => fetchZips(shas))),
			Effect.map((triple) =>
				PackagedChange.of(triple[0], triple[1], triple[2]),
			),
		);
	}
	if (first instanceof TargetUrl) {
		return Effect.fail(UnknownFormat);
	}
	return decodePr(first);
}

export { decode, encode };
