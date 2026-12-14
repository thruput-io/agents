import { Effect } from "effect";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import type { TargetUrl } from "../../domain/target-url.ts";

const PULL_PATH =
	/^\/(?<owner>[^/]+)\/(?<repo>[^/]+)\/pull\/(?<pullNumber>[1-9]\d*)(?:\/.*)?$/u;

interface GitHubParts {
	readonly apiBase: string;
	readonly owner: string;
	readonly repo: string;
	readonly pullNumber: number;
}

const apiBaseFor = (
	parsed: URL,
	configuredApiUrl: string | undefined,
): string | undefined => {
	if (parsed.protocol === "https:" && parsed.hostname === "github.com") {
		return "https://api.github.com";
	}

	if (
		configuredApiUrl !== undefined &&
		parsed.origin === new URL(configuredApiUrl).origin
	) {
		return configuredApiUrl;
	}

	return undefined;
};

class GitHubTarget {
	private readonly parts: GitHubParts;

	private constructor(parts: GitHubParts) {
		this.parts = parts;
		Object.freeze(this);
	}

	static of(
		url: TargetUrl,
		configuredApiUrl: string | undefined,
	): Effect.Effect<GitHubTarget, UnknownFormat> {
		return Effect.try({
			try: () => new URL(url.address()),
			catch: (): UnknownFormat => UnknownFormat,
		}).pipe(
			Effect.flatMap((parsed) =>
				GitHubTarget.fromParsed(parsed, configuredApiUrl),
			),
		);
	}

	private static fromParsed(
		parsed: URL,
		configuredApiUrl: string | undefined,
	): Effect.Effect<GitHubTarget, UnknownFormat> {
		const apiBase = apiBaseFor(parsed, configuredApiUrl);
		const groups = PULL_PATH.exec(parsed.pathname)?.groups;

		if (apiBase === undefined || groups === undefined) {
			return Effect.fail(UnknownFormat);
		}

		const { owner, repo, pullNumber } = groups;

		if (owner === undefined || repo === undefined || pullNumber === undefined) {
			return Effect.fail(UnknownFormat);
		}

		return Effect.succeed(
			new GitHubTarget({
				apiBase,
				owner,
				repo,
				pullNumber: Number(pullNumber),
			}),
		);
	}

	pullRequest(): URL {
		const { apiBase, owner, repo, pullNumber } = this.parts;

		return new URL(`/repos/${owner}/${repo}/pulls/${pullNumber}`, apiBase);
	}

	reportUrl(): URL {
		const { apiBase, owner, repo, pullNumber } = this.parts;

		return new URL(
			`/repos/${owner}/${repo}/pulls/${pullNumber}/reviews`,
			apiBase,
		);
	}

	zipballUrl(ref: string): URL {
		const { apiBase, owner, repo } = this.parts;

		return new URL(
			`/repos/${owner}/${repo}/zipball/${encodeURIComponent(ref)}`,
			apiBase,
		);
	}
}

const encode = (
	url: TargetUrl,
	configuredApiUrl: string | undefined,
): Effect.Effect<GitHubTarget, UnknownFormat> =>
	GitHubTarget.of(url, configuredApiUrl);

const hostFailure = (): HostError => HostError;

export { encode, hostFailure };
