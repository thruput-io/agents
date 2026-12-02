import { Match } from "effect";
import { z } from "zod";
import { Acknowledgement } from "../domain/acknowledgement.ts";
import { Back } from "../domain/back.ts";
import { Forward } from "../domain/forward.ts";
import { type Happened, History } from "../domain/history.ts";
import { HostError } from "../domain/host-error.ts";
import type { Page } from "../domain/page.ts";
import { Posted } from "../domain/posted.ts";
import { type Recorded, Review } from "../domain/review.ts";
import type { TargetUrl } from "../domain/target-url.ts";
import { Verdict } from "../domain/verdict.ts";
import type { PageText } from "../generated/domain/page-text.g.ts";
import type { StoredRecorded } from "../generated/persistence/stored-recorded.g.ts";
import { StoredRecording } from "../generated/persistence/stored-recording.g.ts";
import { StoredReview } from "../generated/persistence/stored-review.g.ts";
import { StoredStart } from "../generated/persistence/stored-start.g.ts";
import type { StoredVerdict } from "../generated/persistence/stored-verdict.g.ts";
import {
	AcknowledgementCodec,
	instanceOf,
	PageCodec,
	ProbeCodec,
	RuleCodec,
	TargetUrlCodec,
} from "./domain-codecs.ts";

const isPosted = (given: Recorded): given is Posted => given instanceof Posted;
const isHostError = (given: Recorded): given is HostError =>
	given instanceof HostError;
const isForward = (given: Recorded): given is Forward =>
	given instanceof Forward;
const isBack = (given: Recorded): given is Back => given instanceof Back;
const isVerdict = (given: Recorded): given is Verdict =>
	given instanceof Verdict;
const isAcknowledgement = (given: Recorded): given is Acknowledgement =>
	given instanceof Acknowledgement;

const verdictFrom = ({ rule }: StoredVerdict): Verdict =>
	Verdict.on(RuleCodec.decode(rule));

const storedVerdict = (verdict: Verdict): StoredVerdict => ({
	rule: RuleCodec.encode(Verdict.ruleOf(verdict)),
});

const recordedFrom = (stored: StoredRecorded): Recorded =>
	Match.value(stored).pipe(
		Match.when("forward", (): Recorded => Forward.create()),
		Match.when("back", (): Recorded => Back.create()),
		Match.when("posted", (): Recorded => Posted.create()),
		Match.when("host-error", (): Recorded => HostError.create()),
		Match.when(
			{ acknowledgement: Match.defined },
			({ acknowledgement }): Recorded =>
				AcknowledgementCodec.decode(acknowledgement),
		),
		Match.when(
			{ verdict: Match.defined },
			({ verdict }): Recorded => verdictFrom(verdict),
		),
		Match.exhaustive,
	);

const storedRecorded = (recorded: Recorded): StoredRecorded =>
	Match.value(recorded).pipe(
		Match.when(isForward, (): StoredRecorded => "forward"),
		Match.when(isBack, (): StoredRecorded => "back"),
		Match.when(isPosted, (): StoredRecorded => "posted"),
		Match.when(isHostError, (): StoredRecorded => "host-error"),
		Match.when(
			isAcknowledgement,
			(sent: Acknowledgement): StoredRecorded => ({
				acknowledgement: Acknowledgement.shapeOf(sent).sentence,
			}),
		),
		Match.when(
			isVerdict,
			(verdict: Verdict): StoredRecorded => ({
				verdict: storedVerdict(verdict),
			}),
		),
		Match.exhaustive,
	);

const StoredStartCodec = z.codec(StoredStart, instanceOf(Review), {
	decode: ({ url, pages }: StoredStart): Review =>
		Review.of(
			TargetUrlCodec.decode(url),
			pages.map((text: PageText): Page => PageCodec.decode(text)),
			[],
		),
	encode: (review: Review): StoredStart =>
		review.started(
			(url: TargetUrl, pages: readonly Page[]): StoredStart => ({
				url: TargetUrlCodec.encode(url),
				pages: pages.map((page: Page): PageText => PageCodec.encode(page)),
			}),
		),
});

const StoredRecordingCodec = z.codec(StoredRecording, z.custom<Happened>(), {
	decode: ({ probe, recorded }: StoredRecording): Happened => [
		ProbeCodec.decode(probe),
		recordedFrom(recorded),
	],
	encode: ([probe, recorded]: Happened): StoredRecording => ({
		probe: ProbeCodec.encode(probe),
		recorded: storedRecorded(recorded),
	}),
});

const StoredReviewCodec = z.codec(StoredReview, instanceOf(History), {
	decode: ({ start, recordings }: StoredReview): History =>
		History.of(
			TargetUrlCodec.decode(start.url),
			start.pages.map((text: PageText): Page => PageCodec.decode(text)),
			recordings.map(
				(stored: StoredRecording): Happened =>
					StoredRecordingCodec.decode(stored),
			),
		),
	encode: (history: History): StoredReview =>
		history.recorded(
			(
				url: TargetUrl,
				pages: readonly Page[],
				happened: readonly Happened[],
			): StoredReview => ({
				start: {
					url: TargetUrlCodec.encode(url),
					pages: pages.map((page: Page): PageText => PageCodec.encode(page)),
				},
				recordings: happened.map(
					(entry: Happened): StoredRecording =>
						StoredRecordingCodec.encode(entry),
				),
			}),
		),
});

export { StoredRecordingCodec, StoredReviewCodec, StoredStartCodec };
