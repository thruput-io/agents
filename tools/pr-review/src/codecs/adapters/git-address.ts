import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import type { PostCheckoutParams, TreeEntry } from "isomorphic-git";
import { Archive } from "../../domain/archive.ts";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import { PackagedChange } from "../../domain/packaged-change.ts";
import type { Review } from "../../domain/review.ts";
import type { TargetUrl } from "../../domain/target-url.ts";

class GitTargetUrl {
	private readonly url: TargetUrl;
	private readonly repoDir: DirectoryPath;
	private readonly refRange: PostCheckoutParams;
	private readonly adoptError: (
		cause: Error | HostError | UnknownFormat,
	) => HostError;

	private constructor(
		url: TargetUrl,
		repoDir: DirectoryPath,
		refRange: PostCheckoutParams,
	) {
		this.url = url;
		this.repoDir = repoDir;
		this.refRange = refRange;
		this.adoptError = (cause: Error | HostError | UnknownFormat): HostError =>
			HostError.adopt(cause);
		Object.freeze(this);
	}

	private static parseRepoDir(
		repo: TreeEntry["path"],
	): Effect.Effect<DirectoryPath, UnknownFormat> {
		const mapInvalid = (): UnknownFormat => UnknownFormat;
		if (repo.startsWith("file://")) {
			return Effect.try({
				try: () => fileURLToPath(repo),
				catch: mapInvalid,
			}).pipe(
				Effect.flatMap((path) =>
					DirectoryPath.from(path).pipe(Effect.mapError(mapInvalid)),
				),
			);
		}
		return DirectoryPath.from(repo).pipe(Effect.mapError(mapInvalid));
	}

	private static parseRefRange(
		spec: TreeEntry["path"],
	): Effect.Effect<PostCheckoutParams, UnknownFormat> {
		const dots = spec.indexOf("..");
		if (dots <= 0) {
			return Effect.fail(UnknownFormat);
		}
		const base = spec.slice(0, dots);
		const head = spec.slice(dots + "..".length);
		const validBase = !(base.startsWith(".") || base.endsWith("."));
		const validHead = head.length > 0 && !head.startsWith(".");
		if (!(validBase && validHead)) {
			return Effect.fail(UnknownFormat);
		}
		return Effect.succeed(
			Object.freeze({ previousHead: base, newHead: head, type: "branch" }),
		);
	}

	private static parseTarget(
		url: TargetUrl,
	): Effect.Effect<GitTargetUrl, UnknownFormat> {
		const raw = url.address();
		const at = raw.lastIndexOf("@");
		if (at <= 0) {
			return Effect.fail(UnknownFormat);
		}
		return Effect.all({
			repoDir: GitTargetUrl.parseRepoDir(raw.slice(0, at)),
			refRange: GitTargetUrl.parseRefRange(raw.slice(at + 1)),
		}).pipe(
			Effect.map(
				(parts) => new GitTargetUrl(url, parts.repoDir, parts.refRange),
			),
		);
	}

	static from(url: TargetUrl): Effect.Effect<GitTargetUrl, UnknownFormat> {
		return GitTargetUrl.parseTarget(url);
	}

	static adoptReview(
		result: Effect.Effect<Review, Error | HostError | UnknownFormat>,
	): Effect.Effect<Review, HostError> {
		return result.pipe(Effect.mapError((cause) => HostError.adopt(cause)));
	}

	repository(): DirectoryPath {
		return this.repoDir;
	}

	range(): PostCheckoutParams {
		return this.refRange;
	}

	verifiedBy(
		check: Effect.Effect<GitTargetUrl, Error>,
	): Effect.Effect<GitTargetUrl, NotReviewable> {
		return check.pipe(Effect.mapError(this.adoptError));
	}

	toPackagedChange(
		baseZip: Effect.Effect<Uint8Array, Error>,
		headZip: Effect.Effect<Uint8Array, Error>,
	): Effect.Effect<PackagedChange, NotReviewable> {
		return Effect.all(
			{ base: baseZip, head: headZip },
			{ concurrency: "unbounded" },
		).pipe(
			Effect.map((pair) =>
				PackagedChange.of(
					this.url,
					Archive.of(pair.base),
					Archive.of(pair.head),
				),
			),
			Effect.mapError(this.adoptError),
		);
	}
}

Object.freeze(GitTargetUrl);

const encode = (url: TargetUrl): Effect.Effect<GitTargetUrl, UnknownFormat> =>
	GitTargetUrl.from(url);

const decode = (
	result: Effect.Effect<Review, Error | HostError | UnknownFormat>,
): Effect.Effect<Review, HostError> => GitTargetUrl.adoptReview(result);

export type { GitTargetUrl };
export { decode, encode };
