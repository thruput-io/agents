import { Match } from "effect";
import { z } from "zod";
import { Acknowledgement } from "../domain/acknowledgement.ts";
import { Back } from "../domain/back.ts";
import { Change } from "../domain/change.ts";
import { Forward } from "../domain/forward.ts";
import { HostError } from "../domain/host-error.ts";
import type { Page } from "../domain/page.ts";
import { Posted } from "../domain/posted.ts";
import type { Probe } from "../domain/probe.ts";
import type { Recorded, Review } from "../domain/review.ts";
import type { TargetUrl } from "../domain/target-url.ts";
import { Verdict } from "../domain/verdict.ts";
import type { Rulebook } from "../generated/perimeters/rulebook.g.ts";
import type { StoredPlace } from "../generated/perimeters/stored-place.g.ts";
import { StoredRecording } from "../generated/perimeters/stored-recording.g.ts";
import type { StoredStart } from "../generated/perimeters/stored-start.g.ts";
import type { StoredVerdict } from "../generated/perimeters/stored-verdict.g.ts";
import { probesIn } from "./rulebook.ts";
import { sessionOf } from "./session.ts";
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

const startedFrom =
	(rulebook: Rulebook, place: StoredPlace) =>
	({ url, pages }: StoredStart): Review =>
		Change.of(
			TargetUrlCodec.decode(url),
			pages.map((text: string): Page => PageCodec.decode(text)),
		).review(probesIn(rulebook)(sessionOf(place)));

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

export type { Recording };
export { RecordingCodec, startedFrom, storedStart };
