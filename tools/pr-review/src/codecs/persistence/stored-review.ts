import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { Effect } from "effect";
import storedReviewSchema from "../../../schemas/stored-review.schema.json" with {
	type: "json",
};
import { Forward } from "../../domain/forward.ts";
import { History } from "../../domain/history.ts";
import { HostError } from "../../domain/host-error.ts";
import { NoReview } from "../../domain/no-review.ts";
import type { NotValid } from "../../domain/not-valid.ts";
import { type Page, pageCodec } from "../../domain/page.ts";
import type { Post } from "../../domain/post.ts";
import { Posted } from "../../domain/posted.ts";
import type { Probe } from "../../domain/probe.ts";
import {
	ProbeProgress,
	type ProbeSnapshot,
} from "../../domain/probe-progress.ts";
import type { Recorded, Review } from "../../domain/review.ts";
import { type TargetUrl, targetUrlCodec } from "../../domain/target-url.ts";
import type { Verdict } from "../../domain/verdict.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import type {
	LedgerEntry,
	PageText,
	PostingState,
	StoredProbeProgress,
	StoredProbeState,
	StoredReview,
	StoredStart,
} from "../../generated/persistence/stored-review.g.ts";
import { decodeProbeHandle, encodeProbeHandle } from "./session-place.ts";
import { decodeLedgerEntry, encodeLedgerEntry } from "./stored-ledger.ts";

const ajv = new Ajv2020({ strict: false });
addFormats.default(ajv);

const checkReview = ajv.compile<StoredReview>(storedReviewSchema);
const checkStart = ajv.compile<StoredStart>({
	...storedReviewSchema.$defs.StoredStart,
	$defs: storedReviewSchema.$defs,
});
const checkProbeProgress = ajv.compile<StoredProbeProgress>({
	...storedReviewSchema.$defs.StoredProbeProgress,
	$defs: storedReviewSchema.$defs,
});

const noReview = (): NoReview => NoReview.create();
const workdirFailed = (): WorkdirFailed => WorkdirFailed.create();

const isPost = (recorded: Recorded): recorded is Post =>
	recorded instanceof Posted || recorded instanceof HostError;

const encodePostingState = (posts: readonly Post[]): PostingState => {
	if (posts.some((post: Post) => post instanceof Posted)) {
		return "posted";
	}

	if (posts.some((post: Post) => post instanceof HostError)) {
		return "failed";
	}

	return "pending";
};

const decodePostingState = (state: PostingState): readonly Post[] => {
	if (state === "posted") {
		return [Posted.create()];
	}

	if (state === "failed") {
		return [HostError.create()];
	}

	return [];
};

const encodeStoredStart = (
	review: Review,
): Effect.Effect<StoredStart, WorkdirFailed> =>
	review
		.started(
			(
				url: TargetUrl,
				pages: readonly Page[],
			): Effect.Effect<StoredStart, NotValid> =>
				Effect.all({
					url: targetUrlCodec.encode(url),
					pages: Effect.all(pages.map(pageCodec.encode)),
				}),
		)
		.pipe(
			Effect.mapError(workdirFailed),
			Effect.filterOrFail(checkStart, workdirFailed),
		);

const encodeStoredProbe = (
	probe: Probe,
	progress: ProbeProgress,
): Effect.Effect<StoredProbeProgress, NoReview> =>
	Effect.all({
		probe: encodeProbeHandle(probe),
		progress: progress.fold<Effect.Effect<StoredProbeState, NotValid>>(
			(): Effect.Effect<StoredProbeState, NotValid> =>
				Effect.succeed({ acknowledged: false }),
			(
				steps: readonly Forward[],
				verdicts: readonly Verdict[],
			): Effect.Effect<StoredProbeState, NotValid> =>
				Effect.all(verdicts.map(encodeLedgerEntry)).pipe(
					Effect.map(
						(ledger: LedgerEntry[]): StoredProbeState => ({
							acknowledged: true,
							pageIndex: steps.length,
							ledger,
						}),
					),
				),
		),
	}).pipe(
		Effect.mapError(noReview),
		Effect.filterOrFail(checkProbeProgress, noReview),
	);

const progressFrom = (
	progress: StoredProbeState,
): Effect.Effect<ProbeProgress, NotValid> => {
	if (!progress.acknowledged) {
		return Effect.succeed(ProbeProgress.unacknowledged());
	}

	return Effect.all(progress.ledger.map(decodeLedgerEntry)).pipe(
		Effect.map(
			(verdicts: Verdict[]): ProbeProgress =>
				ProbeProgress.acknowledged(
					Array.from(
						{ length: progress.pageIndex },
						(): Forward => Forward.create(),
					),
					verdicts,
				),
		),
	);
};

const decodeStoredProbe = (
	stored: StoredProbeProgress,
): Effect.Effect<ProbeSnapshot, NotValid> =>
	Effect.all([decodeProbeHandle(stored.probe), progressFrom(stored.progress)]);

const historyFromValid =
	(valid: StoredReview) =>
	(pages: Page[]): Effect.Effect<History, NotValid> =>
		Effect.all(valid.probes.map(decodeStoredProbe)).pipe(
			Effect.map(
				(probes: ProbeSnapshot[]): History =>
					History.of(
						targetUrlCodec.decode(valid.start.url),
						pages,
						decodePostingState(valid.posting),
					).withProbes(probes),
			),
		);

const decodeValidReview = (
	valid: StoredReview,
): Effect.Effect<History, NoReview> =>
	Effect.succeed(
		valid.start.pages.map((text: PageText): Page => pageCodec.decode(text)),
	).pipe(Effect.flatMap(historyFromValid(valid)), Effect.mapError(noReview));

const decodeStoredReview = (
	raw: StoredReview,
): Effect.Effect<History, NoReview> =>
	Effect.succeed(raw).pipe(
		Effect.filterOrFail(checkReview, noReview),
		Effect.flatMap(decodeValidReview),
	);

export {
	decodeStoredReview,
	encodePostingState,
	encodeStoredProbe,
	encodeStoredStart,
	isPost,
	noReview,
	workdirFailed,
};
