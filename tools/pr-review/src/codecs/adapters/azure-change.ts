import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import { AlreadyReviewed, HostError, Refused } from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { TargetUrl } from "../../domain/target-url.ts";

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

export type { AzurePullSnapshot, AzureThreadEntry };
export { checkReviewable, hostFailure, packageChange };
