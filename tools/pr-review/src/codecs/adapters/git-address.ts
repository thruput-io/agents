import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import type git from "isomorphic-git";
import { Archive } from "../../domain/archive.ts";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type { Verdict } from "../../generated/domain/domain.g.ts";

const RANGE = /^(?<repo>.+)@(?<base>[^.]+(?:\.[^.]+)*)\.\.(?<head>[^.].*)$/u;

const unknownFormat = (): UnknownFormat => UnknownFormat;
const hostError = (err: Error | HostError | UnknownFormat): HostError => {
	if (err instanceof Error) {
		return HostError.fromCause(err);
	}
	return err.onCause({
		present: (cause: Error) => HostError.fromCause(cause),
		absent: () => HostError,
	});
};

const localPathOf = (
	raw: string,
): Effect.Effect<
	Parameters<typeof git.findRoot>[0]["filepath"],
	UnknownFormat
> => {
	if (raw.startsWith("file://")) {
		return Effect.try({
			try: () => fileURLToPath(raw),
			catch: unknownFormat,
		});
	}

	if (isAbsolute(raw)) {
		return Effect.succeed(raw);
	}

	return Effect.fail(unknownFormat());
};

const encode = (
	url: TargetUrl,
): Effect.Effect<
	readonly [
		Parameters<typeof git.findRoot>[0]["filepath"],
		readonly [
			Parameters<typeof git.resolveRef>[0]["ref"],
			Parameters<typeof git.resolveRef>[0]["ref"],
		],
	],
	UnknownFormat
> =>
	Effect.fromNullishOr(RANGE.exec(url.address())?.groups).pipe(
		Effect.mapError(unknownFormat),
		Effect.flatMap((groups: Record<string, string | undefined>) => {
			const { repo, base, head } = groups;

			if (repo === undefined || base === undefined || head === undefined) {
				return Effect.fail(unknownFormat());
			}

			return localPathOf(repo).pipe(
				Effect.map(
					(
						repoPath: Parameters<typeof git.findRoot>[0]["filepath"],
					): readonly [
						Parameters<typeof git.findRoot>[0]["filepath"],
						readonly [
							Parameters<typeof git.resolveRef>[0]["ref"],
							Parameters<typeof git.resolveRef>[0]["ref"],
						],
					] => [repoPath, [base, head]],
				),
			);
		}),
	);

function decode(
	result: Effect.Effect<readonly Verdict[], UnknownFormat | HostError>,
): Effect.Effect<readonly Verdict[], HostError>;
function decode(
	url: TargetUrl,
	check: () => Promise<void>,
	load: () => Promise<readonly [Uint8Array, Uint8Array]>,
): Effect.Effect<PackagedChange, HostError>;
function decode(
	first:
		| TargetUrl
		| Effect.Effect<readonly Verdict[], UnknownFormat | HostError>,
	check?: () => Promise<void>,
	load?: () => Promise<readonly [Uint8Array, Uint8Array]>,
):
	| Effect.Effect<PackagedChange, HostError>
	| Effect.Effect<readonly Verdict[], HostError> {
	if (!(first instanceof TargetUrl)) {
		return first.pipe(Effect.mapError(hostError));
	}

	if (check === undefined || load === undefined) {
		return Effect.fail(HostError);
	}

	return Effect.tryPromise(check).pipe(
		Effect.mapError(hostError),
		Effect.map(
			(): PackagedChange => ({
				readArchives: (): Effect.Effect<
					readonly [TargetUrl, Archive, Archive],
					HostError
				> =>
					Effect.tryPromise(load).pipe(
						Effect.mapError(hostError),
						Effect.map(
							([baseZip, headZip]: readonly [
								Uint8Array,
								Uint8Array,
							]): readonly [TargetUrl, Archive, Archive] => [
								first,
								Archive.of(baseZip),
								Archive.of(headZip),
							],
						),
					),
			}),
		),
	);
}

export { decode, encode };
