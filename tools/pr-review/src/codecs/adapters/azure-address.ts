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

const DEV_AZURE_PATH =
	/^\/(?<org>[^/]+)\/(?<project>[^/]+)\/_git\/(?<repo>[^/]+)\/pullrequest\/(?<id>[1-9]\d*)(?:\/.*)?$/iu;
const VISUALSTUDIO_PATH =
	/^\/(?<project>[^/]+)\/_git\/(?<repo>[^/]+)\/pullrequest\/(?<id>[1-9]\d*)(?:\/.*)?$/iu;
const VISUALSTUDIO_HOST = /^(?<org>[^.]+)\.visualstudio\.com$/iu;

interface AzurePullSnapshot {
	readonly status: string;
	readonly mergeStatus: string | null | undefined;
	readonly baseSha: string;
	readonly headSha: string;
}

interface AzureThreadEntry {
	readonly deleted: boolean;
	readonly firstComment: string | null | undefined;
}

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

const visualStudioParts = (
	parsed: URL,
): Effect.Effect<AzureParts, UnknownFormat> => {
	const hostGroups = VISUALSTUDIO_HOST.exec(parsed.hostname)?.groups;
	const pathGroups = VISUALSTUDIO_PATH.exec(parsed.pathname)?.groups;

	if (hostGroups === undefined) {
		return Effect.fail(UnknownFormat);
	}

	const { org } = hostGroups;
	return toParts(org, pathGroups);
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

	if (parsed.protocol === "https:") {
		return visualStudioParts(parsed);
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

const checkReviewable = (
	pr: AzurePullSnapshot,
	threads: readonly AzureThreadEntry[],
): Effect.Effect<readonly [string, string], NotReviewable> => {
	const reviewed = threads.some(
		(thread) =>
			!thread.deleted &&
			typeof thread.firstComment === "string" &&
			thread.firstComment.startsWith("**Verdict:") &&
			thread.firstComment.includes(pr.headSha),
	);

	if (reviewed) {
		return Effect.fail(AlreadyReviewed);
	}

	if (pr.status !== "active" || pr.mergeStatus === "conflicts") {
		return Effect.fail(Refused);
	}

	return Effect.succeed([pr.baseSha, pr.headSha] as const);
};

const packageChange = (
	url: TargetUrl,
	load: () => Effect.Effect<readonly [Uint8Array, Uint8Array], HostError>,
): PackagedChange => ({
	readArchives: (): Effect.Effect<
		readonly [TargetUrl, Archive, Archive],
		HostError
	> =>
		load().pipe(
			Effect.map(([baseZip, headZip]) => [
				url,
				Archive.of(baseZip),
				Archive.of(headZip),
			]),
		),
});

const hostFailure = (): HostError => HostError;

export type { AzurePullSnapshot, AzureTarget, AzureThreadEntry };
export { checkReviewable, encode, hostFailure, packageChange };
