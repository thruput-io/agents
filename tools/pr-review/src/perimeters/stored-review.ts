import { Match } from "effect";
import { z } from "zod";
import { Acknowledgement } from "../domain/acknowledgement.ts";
import { Back } from "../domain/back.ts";
import { Forward } from "../domain/forward.ts";
import { type Happened, History } from "../domain/history.ts";
import { HostError } from "../domain/host-error.ts";
import type { Page } from "../domain/page.ts";
import { Posted } from "../domain/posted.ts";
import type { Probe } from "../domain/probe.ts";
import type { Recorded, Review } from "../domain/review.ts";
import type { TargetUrl } from "../domain/target-url.ts";
import { Verdict } from "../domain/verdict.ts";
import type { StoredPlace } from "../generated/perimeters/stored-place.g.ts";
import { StoredRecording } from "../generated/perimeters/stored-recording.g.ts";
import type { StoredReview } from "../generated/perimeters/stored-review.g.ts";
import type { StoredStart } from "../generated/perimeters/stored-start.g.ts";
import type { StoredVerdict } from "../generated/perimeters/stored-verdict.g.ts";
import { heldBy } from "./probe-session.ts";
import {
	AcknowledgementCodec,
	PageCodec,
	ProbeCodec,
	RuleCodec,
	TargetUrlCodec,
} from "./values.ts";

type StoredRecorded = StoredRecording["recorded"];

interface Recording {
	readonly probe: Probe;
	readonly recorded: Recorded;
}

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
			{ acknowledgement: Match.string },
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
				acknowledgement: AcknowledgementCodec.encode(sent),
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

const storedStart = (review: Review): StoredStart =>
	review.started(
		(url: TargetUrl, pages: readonly Page[]): StoredStart => ({
			url: TargetUrlCodec.encode(url),
			pages: pages.map((page: Page): string => PageCodec.encode(page)),
		}),
	);

const RecordingCodec = z.codec(StoredRecording, z.custom<Recording>(), {
	decode: ({ probe, recorded }: StoredRecording): Recording => ({
		probe: ProbeCodec.decode(probe),
		recorded: recordedFrom(recorded),
	}),
	encode: ({ probe, recorded }: Recording): StoredRecording => ({
		probe: ProbeCodec.encode(probe),
		recorded: storedRecorded(recorded),
	}),
});

const historyFrom = ({ start, recordings }: StoredReview): History =>
	History.of(
		TargetUrlCodec.decode(start.url),
		start.pages.map((text: string): Page => PageCodec.decode(text)),
		recordings.map((stored: StoredRecording): Happened => {
			const { probe, recorded } = RecordingCodec.decode(stored);

			return [probe, recorded];
		}),
	);

const placeHeldBy = (probe: Probe): StoredPlace => heldBy(probe).place;

const storedRecording = (probe: Probe, recorded: Recorded): StoredRecording =>
	RecordingCodec.encode({ probe, recorded });

export { historyFrom, placeHeldBy, storedRecording, storedStart };
