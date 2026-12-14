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
} from "../../generated/adapters/azure/client.g.ts";

const DEV_AZURE_PATH =
	/^\/(?<org>[^/]+)\/(?<project>[^/]+)\/_git\/(?<repo>[^/]+)\/pullrequest\/(?<id>[1-9]\d*)(?:\/.*)?$/iu;

interface AzureParts {
	readonly organization: string;
	readonly project: string;
	readonly repository: string;
	readonly pullRequestId: number;
}

const toParts = (
	org: string | undefined,
	groups: Record<string, string | undefined> | undefined,
): Effect.Effect<AzureParts, UnknownFormat> => {
	if (org === undefined || groups === undefined) {
		return Effect.fail(UnknownFormat);
	}

	const { project, repo, id } = groups;

	if (project === undefined || repo === undefined || id === undefined) {
		return Effect.fail(UnknownFormat);
	}

	return Effect.succeed({
		organization: org,
		project,
		repository: repo,
		pullRequestId: Number(id),
	});
};

const devAzureParts = (
	pathname: string,
): Effect.Effect<AzureParts, UnknownFormat> => {
	const groups = DEV_AZURE_PATH.exec(pathname)?.groups;

	if (groups === undefined) {
		return Effect.fail(UnknownFormat);
	}

	const { org } = groups;
	return toParts(org, groups);
};

const partsFrom = (
	parsed: URL,
	configuredApiUrl: string | undefined,
): Effect.Effect<AzureParts, UnknownFormat> => {
	if (parsed.protocol === "https:" && parsed.hostname === "dev.azure.com") {
		return devAzureParts(parsed.pathname);
	}

	if (
		configuredApiUrl !== undefined &&
		parsed.origin === new URL(configuredApiUrl).origin
	) {
		return devAzureParts(parsed.pathname);
	}

	return Effect.fail(UnknownFormat);
};

class AzureTarget {
	private readonly parts: AzureParts;

	private constructor(parts: AzureParts) {
		this.parts = parts;
		Object.freeze(this);
	}

	static of(
		url: TargetUrl,
		configuredApiUrl: string | undefined,
	): Effect.Effect<AzureTarget, UnknownFormat> {
		return Effect.try({
			try: () => new URL(url.address()),
			catch: (): UnknownFormat => UnknownFormat,
		}).pipe(
			Effect.flatMap((parsed) => partsFrom(parsed, configuredApiUrl)),
			Effect.map((parts) => new AzureTarget(parts)),
		);
	}

	coordinates(): readonly [string, string, string, number] {
		const { organization, project, repository, pullRequestId } = this.parts;

		return [organization, project, repository, pullRequestId];
	}
}

const encode = (
	url: TargetUrl,
	configuredApiUrl: string | undefined,
): Effect.Effect<AzureTarget, UnknownFormat> =>
	AzureTarget.of(url, configuredApiUrl);

const checkValidated = (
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

const checkReviewable = (
	rawPr: AzurePullRequest,
	rawThreads: AzureThreadsList,
): Effect.Effect<readonly [string, string], NotReviewable> =>
	Effect.try({
		try: () =>
			[
				PullRequestsGetResponse.decode(rawPr),
				PullRequestThreadsListResponse.decode(rawThreads),
			] as const,
		catch: hostFailure,
	}).pipe(Effect.flatMap(([pr, threads]) => checkValidated(pr, threads)));

const packageChange = (
	url: TargetUrl,
	load: () => Effect.Effect<readonly [Uint8Array, Uint8Array], Error>,
): PackagedChange => ({
	readArchives: (): Effect.Effect<
		readonly [TargetUrl, Archive, Archive],
		HostError
	> =>
		load().pipe(
			Effect.mapError(hostFailure),
			Effect.map(([baseZip, headZip]) => [
				url,
				Archive.of(baseZip),
				Archive.of(headZip),
			]),
		),
});

const hostFailure = (): HostError => HostError;

export type { AzureTarget };
export { checkReviewable, encode, hostFailure, packageChange };
