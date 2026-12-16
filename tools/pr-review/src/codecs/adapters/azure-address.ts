import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import {
	AlreadyReviewed,
	HostError,
	Refused,
	UnknownFormat,
} from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import {
	PullRequestsGetPullRequestResponse,
	PullRequestThreadsListResponse,
} from "../../generated/adapters/azure/azure.g.ts";
import type {
	GitPullRequest,
	PullRequestThreadsList200,
} from "../../generated/adapters/azure/client.g.ts";

const DEV_AZURE_HOST = "dev.azure.com";
const PR_PATH =
	/^\/(?<org>[^/]+)\/(?<project>[^/]+)\/_git\/(?<repo>[^/]+)\/pullrequest\/(?<pr>[1-9]\d*)(?:\/.*)?$/u;
const DECIMAL_RADIX = 10;

const unknownFormat = (): UnknownFormat => UnknownFormat;
const hostError = (err: Error): HostError => HostError.fromCause(err);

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
			(parsed) =>
				(parsed.protocol === "https:" || parsed.protocol === "http:") &&
				parsed.hostname.toLowerCase() === DEV_AZURE_HOST,
			unknownFormat,
		),
		Effect.flatMap((parsed) =>
			Effect.fromNullishOr(PR_PATH.exec(parsed.pathname)?.groups).pipe(
				Effect.mapError(unknownFormat),
			),
		),
		Effect.flatMap(decodeGroups),
	);

const checkReviewable = (
	pr: GitPullRequest,
	threads: PullRequestThreadsList200,
): Effect.Effect<readonly [string, string], NotReviewable> => {
	const headSha = pr.lastMergeSourceCommit?.commitId;
	const baseSha = pr.lastMergeTargetCommit?.commitId;
	if (!(headSha && baseSha)) {
		return Effect.fail(
			HostError.withDetails("pull request missing commit SHAs"),
		);
	}
	const reviewed = threads.value.some((thread) => {
		const content = thread.comments?.[0]?.content;
		return (
			thread.isDeleted !== true &&
			typeof content === "string" &&
			content.startsWith("**Verdict:") &&
			content.includes(headSha)
		);
	});
	if (reviewed) {
		return Effect.fail(AlreadyReviewed);
	}
	if (pr.status !== "active" || pr.mergeStatus === "conflicts") {
		return Effect.fail(Refused);
	}
	return Effect.succeed([baseSha, headSha] as const);
};

const decode = (
	url: TargetUrl,
	fetched: Effect.Effect<
		readonly [GitPullRequest, PullRequestThreadsList200],
		Error
	>,
	load: (
		refs: readonly [string, string],
	) => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
): Effect.Effect<PackagedChange, NotReviewable> =>
	fetched.pipe(
		Effect.mapError(hostError),
		Effect.flatMap(([rawPull, rawThreads]) =>
			Effect.try(
				() =>
					[
						PullRequestsGetPullRequestResponse.decode(rawPull),
						PullRequestThreadsListResponse.decode(rawThreads),
					] as const,
			).pipe(Effect.mapError(hostError)),
		),
		Effect.flatMap(([pr, threads]) => checkReviewable(pr, threads)),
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
