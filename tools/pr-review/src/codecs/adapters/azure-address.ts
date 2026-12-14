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
	PullRequestsGetResponse,
	PullRequestThreadsListResponse,
} from "../../generated/adapters/azure/azure.g.ts";
import type {
	AzurePullRequest,
	AzureThreadsList,
	pullRequestsGet,
} from "../../generated/adapters/azure/client.g.ts";

const DEV_AZURE_PATH =
	/^\/(?<org>[^/]+)\/(?<project>[^/]+)\/_git\/(?<repo>[^/]+)\/pullrequest\/(?<id>[1-9]\d*)(?:\/.*)?$/iu;

const hostError = (): HostError => HostError;
const unknownFormat = (): UnknownFormat => UnknownFormat;

const isAllowedOrigin = (
	parsed: URL,
	configuredApiUrl: string | undefined,
): boolean => {
	if (parsed.protocol === "https:" && parsed.hostname === "dev.azure.com") {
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
		Parameters<typeof pullRequestsGet>[0],
		Parameters<typeof pullRequestsGet>[1],
		Parameters<typeof pullRequestsGet>[2],
		Parameters<typeof pullRequestsGet>[3],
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
			const groups = DEV_AZURE_PATH.exec(parsed.pathname)?.groups;

			if (groups === undefined) {
				return Effect.fail(UnknownFormat);
			}

			const { org, project, repo, id } = groups;

			if (
				org === undefined ||
				project === undefined ||
				repo === undefined ||
				id === undefined
			) {
				return Effect.fail(UnknownFormat);
			}

			return Effect.succeed([org, project, repo, Number(id)] as const);
		}),
	);

const checkReviewable = (
	pr: AzurePullRequest,
	threads: AzureThreadsList,
): Effect.Effect<readonly [string, string], NotReviewable> => {
	const headSha = pr.lastMergeSourceCommit.commitId;
	const reviewed = threads.value.some((thread) => {
		const content = thread.comments[0]?.content;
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

	return Effect.succeed([pr.lastMergeTargetCommit.commitId, headSha] as const);
};

const decode = (
	url: TargetUrl,
	fetched: Effect.Effect<readonly [AzurePullRequest, AzureThreadsList], Error>,
	load: (
		refs: readonly [string, string],
	) => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
): Effect.Effect<PackagedChange, NotReviewable> =>
	fetched.pipe(
		Effect.mapError(hostError),
		Effect.flatMap(([rawPull, rawThreads]) =>
			Effect.try({
				try: () =>
					[
						PullRequestsGetResponse.decode(rawPull),
						PullRequestThreadsListResponse.decode(rawThreads),
					] as const,
				catch: hostError,
			}),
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
