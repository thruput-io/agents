import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { Effect, Match } from "effect";
import storedReviewSchema from "../../../schemas/stored-review.schema.json" with {
	type: "json",
};
import { Acknowledgement } from "../../domain/acknowledgement.ts";
import { Back } from "../../domain/back.ts";
import { Forward } from "../../domain/forward.ts";
import { History } from "../../domain/history.ts";
import { HostError } from "../../domain/host-error.ts";
import { NoReview } from "../../domain/no-review.ts";
import { Page } from "../../domain/page.ts";
import { Posted } from "../../domain/posted.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Recorded, Review } from "../../domain/review.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { Verdict } from "../../domain/verdict.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import type {
	LedgerEntry,
	PageText,
	StoredPost,
	StoredRecorded,
	StoredRecording,
	StoredReview,
	StoredStart,
	StoredTurn,
} from "../../generated/persistence/stored-review.g.ts";
import { decodeProbeHandle, encodeProbeHandle } from "./session-place.ts";
import { decodeLedgerEntry, encodeLedgerEntry } from "./stored-ledger.ts";

const ajv = new Ajv2020();
addFormats.default(ajv);

const checkReview = ajv.compile<StoredReview>(storedReviewSchema);
const checkStart = ajv.compile<StoredStart>({
	...storedReviewSchema.$defs.StoredStart,
	$defs: storedReviewSchema.$defs,
});
const checkRecording = ajv.compile<StoredRecording>({
	...storedReviewSchema.$defs.StoredRecording,
	$defs: storedReviewSchema.$defs,
});
const checkTurn = ajv.compile<StoredTurn>(storedReviewSchema.$defs.StoredTurn);
const checkPost = ajv.compile<StoredPost>(storedReviewSchema.$defs.StoredPost);

const noReview = (): NoReview => NoReview.create();
const workdirFailed = (): WorkdirFailed => WorkdirFailed.create();

const isAcknowledgement = (recorded: Recorded): recorded is Acknowledgement =>
	recorded instanceof Acknowledgement;
const isVerdict = (recorded: Recorded): recorded is Verdict =>
	recorded instanceof Verdict;
const isForward = (recorded: Recorded): recorded is Forward =>
	recorded instanceof Forward;
const isBack = (recorded: Recorded): recorded is Back =>
	recorded instanceof Back;
const isPosted = (recorded: Recorded): recorded is Posted =>
	recorded instanceof Posted;
const isHostError = (recorded: Recorded): recorded is HostError =>
	recorded instanceof HostError;

const turnAt = (index: number): Effect.Effect<StoredTurn, NoReview> =>
	Effect.fromNullishOr(storedReviewSchema.$defs.StoredTurn.enum[index]).pipe(
		Effect.mapError(noReview),
		Effect.filterOrFail(checkTurn, noReview),
	);

const postAt = (index: number): Effect.Effect<StoredPost, NoReview> =>
	Effect.fromNullishOr(storedReviewSchema.$defs.StoredPost.enum[index]).pipe(
		Effect.mapError(noReview),
		Effect.filterOrFail(checkPost, noReview),
	);

const encodeVerdict = (
	verdict: Verdict,
): Effect.Effect<StoredRecorded, NoReview> =>
	encodeLedgerEntry(verdict).pipe(
		Effect.map((entry: LedgerEntry): StoredRecorded => ({ verdict: entry })),
		Effect.mapError(noReview),
	);

const encodeRecorded = (
	recorded: Recorded,
): Effect.Effect<StoredRecorded, NoReview> =>
	Match.value(recorded).pipe(
		Match.when(isAcknowledgement, () =>
			Effect.succeed<StoredRecorded>({ acknowledged: true }),
		),
		Match.when(isVerdict, encodeVerdict),
		Match.when(isForward, () => turnAt(0)),
		Match.when(isBack, () => turnAt(1)),
		Match.when(isPosted, () => postAt(0)),
		Match.when(isHostError, () => postAt(1)),
		Match.exhaustive,
	);

const decodeScalarRecorded = (recorded: StoredTurn | StoredPost): Recorded => {
	if (recorded === storedReviewSchema.$defs.StoredTurn.enum[0]) {
		return Forward.create();
	}

	if (recorded === storedReviewSchema.$defs.StoredTurn.enum[1]) {
		return Back.create();
	}

	if (recorded === storedReviewSchema.$defs.StoredPost.enum[0]) {
		return Posted.create();
	}

	return HostError.create();
};

const decodeRecorded = (
	recorded: StoredRecorded,
): Effect.Effect<Recorded, NoReview> => {
	if (typeof recorded !== "object") {
		return Effect.succeed(decodeScalarRecorded(recorded));
	}

	if ("acknowledged" in recorded) {
		return Effect.succeed(Acknowledgement.create());
	}

	return decodeLedgerEntry(recorded.verdict).pipe(Effect.mapError(noReview));
};

const encodeStoredStart = (
	review: Review,
): Effect.Effect<StoredStart, WorkdirFailed> =>
	Effect.succeed(
		review.started(
			(url: TargetUrl, pages: readonly Page[]): StoredStart => ({
				url: url.address,
				pages: pages.map((page: Page): PageText => page.text),
			}),
		),
	).pipe(Effect.filterOrFail(checkStart, workdirFailed));

const encodeStoredRecording = (
	probe: Probe,
	recorded: Recorded,
): Effect.Effect<StoredRecording, NoReview> =>
	Effect.all({
		probe: encodeProbeHandle(probe).pipe(Effect.mapError(noReview)),
		recorded: encodeRecorded(recorded),
	}).pipe(Effect.filterOrFail(checkRecording, noReview));

const decodeRecording = (
	recording: StoredRecording,
): Effect.Effect<readonly [Probe, Recorded], NoReview> =>
	Effect.all([
		decodeProbeHandle(recording.probe).pipe(Effect.mapError(noReview)),
		decodeRecorded(recording.recorded),
	]);

const applyRecording = (
	history: History,
	[probe, recorded]: readonly [Probe, Recorded],
): History => history.after(probe, recorded);

const historyFromStart = (start: StoredStart): History =>
	History.of(
		TargetUrl.of(start.url),
		start.pages.map((text: PageText): Page => Page.of(text)),
		[],
	);

const decodeValidReview = (
	valid: StoredReview,
): Effect.Effect<History, NoReview> =>
	Effect.all(valid.recordings.map(decodeRecording)).pipe(
		Effect.map(
			(decoded: readonly (readonly [Probe, Recorded])[]): History =>
				decoded.reduce(applyRecording, historyFromStart(valid.start)),
		),
	);

const decodeStoredReview = (
	raw: StoredReview,
): Effect.Effect<History, NoReview> =>
	Effect.succeed(raw).pipe(
		Effect.filterOrFail(checkReview, noReview),
		Effect.flatMap(decodeValidReview),
	);

export {
	decodeStoredReview,
	encodeStoredRecording,
	encodeStoredStart,
	noReview,
	workdirFailed,
};
