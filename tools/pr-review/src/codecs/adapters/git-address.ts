import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import { PackagedChange } from "../../domain/packaged-change.ts";
import type { Review } from "../../domain/review.ts";
import { TargetUrl } from "../../domain/target-url.ts";

const RANGE = /^(?<repo>.+)@(?<base>[^.]+(?:\.[^.]+)*)\.\.(?<head>[^.].*)$/u;
const FILE_URL = /^file:\/\//u;

const unknownFormat = (): UnknownFormat => UnknownFormat;
const hostError = (err: Error | HostError | UnknownFormat): HostError =>
	HostError.adopt(err);

const resolveRepoPath = (
	groups: Record<string, string>,
): Effect.Effect<
	readonly [string, readonly [string, string]],
	UnknownFormat
> => {
	const { repo, base, head } = groups;
	if (!(repo && base && head)) {
		return Effect.fail(UnknownFormat);
	}
	if (FILE_URL.test(repo)) {
		return Effect.try({
			try: () => fileURLToPath(repo),
			catch: unknownFormat,
		}).pipe(Effect.map((repoPath) => [repoPath, [base, head]] as const));
	}
	if (isAbsolute(repo)) {
		return Effect.succeed([repo, [base, head]] as const);
	}
	return Effect.fail(UnknownFormat);
};

const encode = (
	url: TargetUrl,
): Effect.Effect<readonly [string, readonly [string, string]], UnknownFormat> =>
	Effect.fromNullishOr(RANGE.exec(url.address())?.groups).pipe(
		Effect.mapError(unknownFormat),
		Effect.flatMap(resolveRepoPath),
	);

function decode(
	result: Effect.Effect<Review, UnknownFormat | HostError>,
): Effect.Effect<Review, HostError>;
function decode(
	url: TargetUrl,
	check: () => Promise<void>,
	load: () => Promise<readonly [Uint8Array, Uint8Array]>,
): Effect.Effect<PackagedChange, HostError>;
function decode(
	first: TargetUrl | Effect.Effect<Review, UnknownFormat | HostError>,
	check?: () => Promise<void>,
	load?: () => Promise<readonly [Uint8Array, Uint8Array]>,
): Effect.Effect<PackagedChange, HostError> | Effect.Effect<Review, HostError> {
	if (!(first instanceof TargetUrl)) {
		return first.pipe(Effect.mapError(hostError));
	}

	if (check === undefined || load === undefined) {
		return Effect.fail(HostError);
	}

	return Effect.tryPromise(check).pipe(
		Effect.mapError(hostError),
		Effect.flatMap(() =>
			Archive.loadPair(first, () => Effect.tryPromise(load)),
		),
		Effect.map((triple) => PackagedChange.of(triple[0], triple[1], triple[2])),
	);
}

export { decode, encode };
