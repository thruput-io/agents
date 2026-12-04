import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import type git from "isomorphic-git";
import { Archive } from "../../domain/archive.ts";
import { HostError } from "../../domain/host-error.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";

const RANGE = /^(?<repo>.+)@(?<base>[^.]+(?:\.[^.]+)*)\.\.(?<head>[^.].*)$/u;

const unknownFormat = (): UnknownFormat => UnknownFormat.create();
const hostError = (): HostError => HostError.create();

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

const parsedRange = (
	url: TargetUrl,
): Effect.Effect<
	readonly [
		Parameters<typeof git.findRoot>[0]["filepath"],
		Parameters<typeof git.resolveRef>[0]["ref"],
		Parameters<typeof git.resolveRef>[0]["ref"],
	],
	UnknownFormat
> =>
	Effect.fromNullishOr(RANGE.exec(url.address)?.groups).pipe(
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
						Parameters<typeof git.resolveRef>[0]["ref"],
						Parameters<typeof git.resolveRef>[0]["ref"],
					] => [repoPath, base, head],
				),
			);
		}),
	);

const encodeGitRepoPath = (
	url: TargetUrl,
): Effect.Effect<
	Parameters<typeof git.findRoot>[0]["filepath"],
	UnknownFormat
> => parsedRange(url).pipe(Effect.map(([repo]) => repo));

const encodeGitRefs = (
	url: TargetUrl,
): Effect.Effect<
	readonly [
		Parameters<typeof git.resolveRef>[0]["ref"],
		Parameters<typeof git.resolveRef>[0]["ref"],
	],
	UnknownFormat
> =>
	parsedRange(url).pipe(
		Effect.map(
			([, base, head]): readonly [
				Parameters<typeof git.resolveRef>[0]["ref"],
				Parameters<typeof git.resolveRef>[0]["ref"],
			] => [base, head],
		),
	);

const decodeArchive = (bytes: Uint8Array): Archive => Archive.of(bytes);

export { decodeArchive, encodeGitRefs, encodeGitRepoPath, hostError };
