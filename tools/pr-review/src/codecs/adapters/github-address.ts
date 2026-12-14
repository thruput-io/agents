import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import {
	AlreadyReviewed,
	HostError,
	Refused,
	TooLarge,
	UnknownFormat,
} from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { TargetUrl } from "../../domain/target-url.ts";

const PULL_PATH =
	/^\/(?<owner>[^/]+)\/(?<repo>[^/]+)\/pull\/(?<pullNumber>[1-9]\d*)(?:\/.*)?$/u;
const MAX_FILES = 50;
const MAX_ADDED = 1500;
const MAX_DIFF = 3000;

interface PullSnapshot {
	readonly state: string;
	readonly mergeableState: string | null | undefined;
	readonly changedFiles: number;
	readonly additions: number;
	readonly deletions: number;
	readonly baseSha: string;
	readonly headSha: string;
}

interface ReviewEntry {
	readonly state: string;
	readonly commitId: string | null;
	readonly body: string;
}

interface GitHubParts {
	readonly apiBase: string;
	readonly owner: string;
	readonly repo: string;
	readonly pullNumber: number;
}

const apiBaseFor = (
	parsed: URL,
	configuredApiUrl: string | undefined,
): Effect.Effect<string, UnknownFormat> => {
	if (parsed.protocol === "https:" && parsed.hostname === "github.com") {
		return Effect.succeed("https://api.github.com");
	}

	if (
		configuredApiUrl !== undefined &&
		parsed.origin === new URL(configuredApiUrl).origin
	) {
		return Effect.succeed(configuredApiUrl);
	}

	return Effect.fail(UnknownFormat);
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
		const groups = PULL_PATH.exec(parsed.pathname)?.groups;

		if (groups === undefined) {
			return Effect.fail(UnknownFormat);
		}

		const { owner, repo, pullNumber } = groups;

		if (owner === undefined || repo === undefined || pullNumber === undefined) {
			return Effect.fail(UnknownFormat);
		}

		return apiBaseFor(parsed, configuredApiUrl).pipe(
			Effect.map(
				(apiBase) =>
					new GitHubTarget({
						apiBase,
						owner,
						repo,
						pullNumber: Number(pullNumber),
					}),
			),
		);
	}

	coordinates(): readonly [string, string, number] {
		return [this.parts.owner, this.parts.repo, this.parts.pullNumber];
	}

	private repoPath(): string {
		return `/repos/${this.parts.owner}/${this.parts.repo}`;
	}

	pullRequest(): URL {
		const { apiBase, pullNumber } = this.parts;
		return new URL(`${this.repoPath()}/pulls/${pullNumber}`, apiBase);
	}

	reportUrl(): URL {
		const { apiBase, pullNumber } = this.parts;
		return new URL(`${this.repoPath()}/pulls/${pullNumber}/reviews`, apiBase);
	}

	zipballUrl(ref: string): URL {
		return new URL(
			`${this.repoPath()}/zipball/${encodeURIComponent(ref)}`,
			this.parts.apiBase,
		);
	}
}

const encode = (
	url: TargetUrl,
	configuredApiUrl: string | undefined,
): Effect.Effect<GitHubTarget, UnknownFormat> =>
	GitHubTarget.of(url, configuredApiUrl);

const checkReviewable = (
	pr: PullSnapshot,
	reviews: readonly ReviewEntry[],
): Effect.Effect<readonly [string, string], NotReviewable> => {
	const reviewed = reviews.some(
		(review) =>
			review.commitId === pr.headSha &&
			review.state !== "DISMISSED" &&
			review.body.startsWith("**Verdict:"),
	);

	if (reviewed) {
		return Effect.fail(AlreadyReviewed);
	}

	if (pr.state !== "open" || pr.mergeableState === "dirty") {
		return Effect.fail(Refused);
	}

	const changed = pr.additions + pr.deletions;

	if (
		pr.changedFiles > MAX_FILES ||
		pr.additions > MAX_ADDED ||
		changed > MAX_DIFF
	) {
		return Effect.fail(TooLarge);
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

export type { GitHubTarget, PullSnapshot, ReviewEntry };
export { checkReviewable, encode, hostFailure, packageChange };
