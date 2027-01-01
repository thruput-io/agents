import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import { HostError, Refused, UnknownFormat } from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import { PackagedChange } from "../../domain/packaged-change.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import {
	type GitPullRequest,
	GitPullRequestMergeStatus,
	GitPullRequestStatus,
	type ItemsListPathParameters,
	type PullRequestsGetPullRequestPathParameters,
	type PullRequestThreadsCreatePathParameters,
} from "../../generated/adapters/azure/client.g.ts";

class AzureTargetUrl {
	private readonly url: TargetUrl;
	private readonly params: PullRequestsGetPullRequestPathParameters;
	private readonly validate: (
		pull: GitPullRequest,
	) => Effect.Effect<GitPullRequest, NotReviewable>;

	private constructor(
		url: TargetUrl,
		params: PullRequestsGetPullRequestPathParameters,
	) {
		this.url = url;
		this.params = params;
		this.validate = AzureTargetUrl.validatePull;
		Object.freeze(this);
	}

	private static decodeSegment(
		raw: PullRequestsGetPullRequestPathParameters["organization"],
	): Effect.Effect<
		PullRequestsGetPullRequestPathParameters["organization"],
		UnknownFormat
	> {
		return Effect.try({
			try: () => decodeURIComponent(raw),
			catch: () => UnknownFormat,
		}).pipe(
			Effect.flatMap((value) => {
				if (value.length > 0) {
					return Effect.succeed(value);
				}
				return Effect.fail(UnknownFormat);
			}),
		);
	}

	private static parsePullId(
		raw: PullRequestsGetPullRequestPathParameters["organization"],
	): Effect.Effect<
		PullRequestsGetPullRequestPathParameters["pullRequestId"],
		UnknownFormat
	> {
		const id = Number(raw);
		if (Number.isInteger(id) && id > 0 && `${id}` === raw) {
			return Effect.succeed(id);
		}
		return Effect.fail(UnknownFormat);
	}

	private static parsePath(
		url: TargetUrl,
		pathname: PullRequestsGetPullRequestPathParameters["organization"],
	): Effect.Effect<AzureTargetUrl, UnknownFormat> {
		const [leading, rawOrg, rawProject, gitSegment, rawRepo, kind, rawPr] =
			pathname.split("/");
		if (
			leading !== "" ||
			gitSegment !== "_git" ||
			kind !== "pullrequest" ||
			!(rawOrg && rawProject && rawRepo && rawPr)
		) {
			return Effect.fail(UnknownFormat);
		}
		return Effect.all({
			organization: AzureTargetUrl.decodeSegment(rawOrg),
			project: AzureTargetUrl.decodeSegment(rawProject),
			repositoryId: AzureTargetUrl.decodeSegment(rawRepo),
			pullRequestId: AzureTargetUrl.parsePullId(rawPr),
		}).pipe(
			Effect.map((params) => new AzureTargetUrl(url, Object.freeze(params))),
		);
	}

	private static parseTarget(
		url: TargetUrl,
		parsed: URL,
	): Effect.Effect<AzureTargetUrl, UnknownFormat> {
		const allowedOrigin =
			parsed.host.toLowerCase() === "dev.azure.com" &&
			(parsed.protocol === "https:" || parsed.protocol === "http:");
		if (!allowedOrigin) {
			return Effect.fail(UnknownFormat);
		}
		return AzureTargetUrl.parsePath(url, parsed.pathname);
	}

	private static validatePull(
		pull: GitPullRequest,
	): Effect.Effect<GitPullRequest, NotReviewable> {
		const headSha = pull.lastMergeSourceCommit?.commitId;
		const baseSha = pull.lastMergeTargetCommit?.commitId;
		if (!(headSha && baseSha)) {
			return Effect.fail(
				HostError.fromCause(new Error("pull request missing commit SHAs")),
			);
		}
		if (
			pull.status !== GitPullRequestStatus.active ||
			pull.mergeStatus === GitPullRequestMergeStatus.conflicts
		) {
			return Effect.fail(Refused);
		}
		return Effect.succeed(pull);
	}

	static from(url: TargetUrl): Effect.Effect<AzureTargetUrl, UnknownFormat> {
		return Effect.try({
			try: () => new URL(url.address()),
			catch: () => UnknownFormat,
		}).pipe(
			Effect.flatMap((parsed) => AzureTargetUrl.parseTarget(url, parsed)),
		);
	}

	static toPackagedChange(
		target: AzureTargetUrl,
		baseArchive: Effect.Effect<Uint8Array, Error>,
		headArchive: Effect.Effect<Uint8Array, Error>,
	): Effect.Effect<PackagedChange, NotReviewable> {
		return Effect.all(
			{ base: baseArchive, head: headArchive },
			{ concurrency: "unbounded" },
		).pipe(
			Effect.map((pair) =>
				PackagedChange.of(
					target.url,
					Archive.of(pair.base),
					Archive.of(pair.head),
				),
			),
			Effect.mapError((cause) => HostError.fromCause(cause)),
		);
	}

	pullRequest(): PullRequestsGetPullRequestPathParameters {
		return this.params;
	}

	threadsTarget(): PullRequestThreadsCreatePathParameters {
		return this.params;
	}

	repository(): ItemsListPathParameters {
		return Object.freeze({
			organization: this.params.organization,
			project: this.params.project,
			repositoryId: this.params.repositoryId,
		});
	}

	reviewablePull(
		pull: Effect.Effect<GitPullRequest, Error>,
	): Effect.Effect<GitPullRequest, NotReviewable> {
		return pull.pipe(
			Effect.mapError((cause) => HostError.fromCause(cause)),
			Effect.flatMap((raw) => this.validate(raw)),
		);
	}
}

Object.freeze(AzureTargetUrl);

const encode = (url: TargetUrl): Effect.Effect<AzureTargetUrl, UnknownFormat> =>
	AzureTargetUrl.from(url);

const decode = (
	target: AzureTargetUrl,
	baseArchive: Effect.Effect<Uint8Array, Error>,
	headArchive: Effect.Effect<Uint8Array, Error>,
): Effect.Effect<PackagedChange, NotReviewable> =>
	AzureTargetUrl.toPackagedChange(target, baseArchive, headArchive);

export type { AzureTargetUrl };
export { decode, encode };
