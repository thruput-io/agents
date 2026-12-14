import { Effect } from "effect";
import { UnknownFormat } from "../../domain/errors.ts";
import type { TargetUrl } from "../../domain/target-url.ts";

const DEV_AZURE_PATH =
	/^\/(?<org>[^/]+)\/(?<project>[^/]+)\/_git\/(?<repo>[^/]+)\/pullrequest\/(?<id>[1-9]\d*)(?:\/.*)?$/iu;
const VISUALSTUDIO_PATH =
	/^\/(?<project>[^/]+)\/_git\/(?<repo>[^/]+)\/pullrequest\/(?<id>[1-9]\d*)(?:\/.*)?$/iu;
const VISUALSTUDIO_HOST = /^(?<org>[^.]+)\.visualstudio\.com$/iu;
const API_VERSION = "7.1";
const CONNECTION_API_VERSION = "7.1-preview.1";

interface AzureParts {
	readonly apiBase: string;
	readonly organization: string;
	readonly project: string;
	readonly repository: string;
	readonly pullRequestId: number;
}

const toParts = (
	apiBase: string,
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
		apiBase,
		organization: org,
		project,
		repository: repo,
		pullRequestId: Number(id),
	});
};

const devAzureParts = (
	apiBase: string,
	pathname: string,
): Effect.Effect<AzureParts, UnknownFormat> => {
	const groups = DEV_AZURE_PATH.exec(pathname)?.groups;

	if (groups === undefined) {
		return Effect.fail(UnknownFormat);
	}

	const { org } = groups;
	return toParts(apiBase, org, groups);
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
	return toParts("https://dev.azure.com", org, pathGroups);
};

const partsFrom = (
	parsed: URL,
	configuredApiUrl: string | undefined,
): Effect.Effect<AzureParts, UnknownFormat> => {
	if (parsed.protocol === "https:" && parsed.hostname === "dev.azure.com") {
		return devAzureParts("https://dev.azure.com", parsed.pathname);
	}

	if (
		configuredApiUrl !== undefined &&
		parsed.origin === new URL(configuredApiUrl).origin
	) {
		return devAzureParts(configuredApiUrl, parsed.pathname);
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

	private repoBasePath(): string {
		const { organization, project, repository } = this.parts;

		return `/${organization}/${project}/_apis/git/repositories/${repository}`;
	}

	pullRequest(): URL {
		const { apiBase, pullRequestId } = this.parts;

		return new URL(
			`${this.repoBasePath()}/pullRequests/${pullRequestId}?api-version=${API_VERSION}`,
			apiBase,
		);
	}

	reportUrl(): URL {
		const { apiBase, pullRequestId } = this.parts;

		return new URL(
			`${this.repoBasePath()}/pullRequests/${pullRequestId}/threads?api-version=${API_VERSION}`,
			apiBase,
		);
	}

	zipballUrl(sha: string): URL {
		const url = new URL(`${this.repoBasePath()}/items`, this.parts.apiBase);
		url.searchParams.set("scopePath", "/");
		url.searchParams.set("recursionLevel", "full");
		url.searchParams.set("$format", "zip");
		url.searchParams.set("versionDescriptor.version", sha);
		url.searchParams.set("versionDescriptor.versionType", "commit");
		url.searchParams.set("zipForUnix", "true");
		url.searchParams.set("api-version", API_VERSION);

		return url;
	}

	connectionDataUrl(): URL {
		const { apiBase, organization } = this.parts;

		return new URL(
			`/${organization}/_apis/connectionData?api-version=${CONNECTION_API_VERSION}`,
			apiBase,
		);
	}

	voteUrl(reviewerId: string): URL {
		const { apiBase, pullRequestId } = this.parts;

		return new URL(
			`${this.repoBasePath()}/pullRequests/${pullRequestId}/reviewers/${encodeURIComponent(reviewerId)}?api-version=${API_VERSION}`,
			apiBase,
		);
	}
}

const encode = (
	url: TargetUrl,
	configuredApiUrl: string | undefined,
): Effect.Effect<AzureTarget, UnknownFormat> =>
	AzureTarget.of(url, configuredApiUrl);

export type { AzureTarget };
export { encode };
