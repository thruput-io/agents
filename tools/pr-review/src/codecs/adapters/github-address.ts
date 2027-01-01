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
	type PullsCreateReviewPathParameters,
	type PullsGetPathParameters,
	type ReposDownloadZipballArchivePathParameters,
} from "../../generated/adapters/github/client.g.ts";
import type {
	GitHubText,
	GitObjectId,
	PullRequestThreadsQueryVariables,
} from "../../generated/adapters/github/graphql.ts";

class GitHubTargetUrl {
	private readonly url: TargetUrl;
	private readonly params: PullsGetPathParameters;
	private readonly validate: (
		pull: PullRequest,
	) => Effect.Effect<PullRequest, NotReviewable>;
	private readonly adoptError: (err: Error) => HostError;

	private constructor(url: TargetUrl, params: PullsGetPathParameters) {
		this.url = url;
		this.params = params;
		this.validate = GitHubTargetUrl.validatePull;
		this.adoptError = (err: Error): HostError => HostError.fromCause(err);
		Object.freeze(this);
	}

	private static parseUrl(url: TargetUrl): Effect.Effect<URL, UnknownFormat> {
		return Effect.try({
			try: () => new URL(url.address()),
			catch: () => UnknownFormat,
		});
	}

	private static parsePullNumber(
		raw: GitHubText,
	): Effect.Effect<PullRequest["number"], UnknownFormat> {
		const decimalRadix = 10;
		const parsed = Number.parseInt(raw, decimalRadix);
		if (parsed > 0 && `${parsed}` === raw) {
			return Effect.succeed(parsed);
		}
		return Effect.fail(UnknownFormat);
	}

	private static parseTarget(
		url: TargetUrl,
		parsed: URL,
	): Effect.Effect<GitHubTargetUrl, UnknownFormat> {
		const isHttp = parsed.protocol === "https:" || parsed.protocol === "http:";
		if (!isHttp || parsed.host.toLowerCase() !== "github.com") {
			return Effect.fail(UnknownFormat);
		}
		const [leading, owner, repo, kind, rawNum] = parsed.pathname.split("/");
		if (
			leading === "" &&
			owner &&
			repo &&
			kind?.toLowerCase() === "pull" &&
			rawNum
		) {
			return GitHubTargetUrl.parsePullNumber(rawNum).pipe(
				Effect.map(
					(pullNumber) =>
						new GitHubTargetUrl(
							url,
							Object.freeze({ owner, repo, pullNumber }),
						),
				),
			);
		}
		return Effect.fail(UnknownFormat);
	}

	private static validatePull(
		pull: PullRequest,
	): Effect.Effect<PullRequest, NotReviewable> {
		const maxFiles = 100;
		const maxAdded = 2000;
		const maxDiff = 4000;
		if (
			pull.state !== PullRequestState.open ||
			pull.mergeable_state === "dirty"
		) {
			return Effect.fail(Refused);
		}
		const changed = pull.additions + pull.deletions;
		if (
			pull.changed_files > maxFiles ||
			pull.additions > maxAdded ||
			changed > maxDiff
		) {
			return Effect.fail(TooLarge);
		}
		return Effect.succeed(pull);
	}

	static from(url: TargetUrl): Effect.Effect<GitHubTargetUrl, UnknownFormat> {
		return GitHubTargetUrl.parseUrl(url).pipe(
			Effect.flatMap((parsed) => GitHubTargetUrl.parseTarget(url, parsed)),
		);
	}

	static toPackagedChange(
		target: GitHubTargetUrl,
		baseZip: Effect.Effect<Uint8Array, Error>,
		headZip: Effect.Effect<Uint8Array, Error>,
	): Effect.Effect<PackagedChange, NotReviewable> {
		return Effect.zipWith(
			baseZip,
			headZip,
			(baseBytes, headBytes) =>
				PackagedChange.of(
					target.url,
					Archive.of(baseBytes),
					Archive.of(headBytes),
				),
			{ concurrent: true },
		).pipe(Effect.mapError((err) => HostError.fromCause(err)));
	}

	pullRequest(): PullsGetPathParameters {
		return this.params;
	}

	reviewTarget(): PullsCreateReviewPathParameters {
		return this.params;
	}

	threadsQuery(): PullRequestThreadsQueryVariables {
		return Object.freeze({
			owner: this.params.owner,
			name: this.params.repo,
			number: this.params.pullNumber,
		});
	}

	archive(ref: GitObjectId): ReposDownloadZipballArchivePathParameters {
		return Object.freeze({
			owner: this.params.owner,
			repo: this.params.repo,
			ref,
		});
	}

	reviewablePull(
		pull: Effect.Effect<PullRequest, Error>,
	): Effect.Effect<PullRequest, NotReviewable> {
		return pull.pipe(
			Effect.mapError(this.adoptError),
			Effect.flatMap((raw) => this.validate(raw)),
		);
	}
}

Object.freeze(GitHubTargetUrl);

const encode = (
	url: TargetUrl,
): Effect.Effect<GitHubTargetUrl, UnknownFormat> => GitHubTargetUrl.from(url);

const decode = (
	target: GitHubTargetUrl,
	baseZip: Effect.Effect<Uint8Array, Error>,
	headZip: Effect.Effect<Uint8Array, Error>,
): Effect.Effect<PackagedChange, NotReviewable> =>
	GitHubTargetUrl.toPackagedChange(target, baseZip, headZip);

export { decode, encode };
