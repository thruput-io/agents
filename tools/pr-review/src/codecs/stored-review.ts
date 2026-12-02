import { Match } from "effect";
import { Acknowledgement } from "../domain/acknowledgement.ts";
import { Back } from "../domain/back.ts";
import { Forward } from "../domain/forward.ts";
import { type Happened, History } from "../domain/history.ts";
import { HostError } from "../domain/host-error.ts";
import type { Page } from "../domain/page.ts";
import { Posted } from "../domain/posted.ts";
import type { Recorded, Review } from "../domain/review.ts";
import type { TargetUrl } from "../domain/target-url.ts";
import { Verdict } from "../domain/verdict.ts";
import type { PageText } from "../generated/domain/page-text.g.ts";
import type { StoredRecorded } from "../generated/persistence/stored-recorded.g.ts";
import { StoredRecording } from "../generated/persistence/stored-recording.g.ts";
import { StoredReview } from "../generated/persistence/stored-review.g.ts";
import { StoredStart } from "../generated/persistence/stored-start.g.ts";
import type { StoredVerdict } from "../generated/persistence/stored-verdict.g.ts";
import {
	decodeAcknowledgement,
	decodePage,
	decodeProbe,
	decodeRule,
	decodeTargetUrl,
	encodePage,
	encodeProbe,
	encodeRule,
	encodeTargetUrl,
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
	Verdict.on(decodeRule(rule));

const storedVerdict = (verdict: Verdict): StoredVerdict => ({
	rule: encodeRule(Verdict.ruleOf(verdict)),
});

const recordedFrom = (stored: StoredRecorded): Recorded =>
	Match.value(stored).pipe(
		Match.when("forward", (): Recorded => Forward.create()),
		Match.when("back", (): Recorded => Back.create()),
		Match.when("posted", (): Recorded => Posted.create()),
		Match.when("host-error", (): Recorded => HostError.create()),
		Match.when(
			{ acknowledgement: Match.defined },
			({ acknowledgement }): Recorded => decodeAcknowledgement(acknowledgement),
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

const encodeStoredStart = (review: Review): StoredStart =>
	StoredStart.encode(
		review.started(
			(url: TargetUrl, pages: readonly Page[]): StoredStart => ({
				url: encodeTargetUrl(url),
				pages: pages.map((page: Page): PageText => encodePage(page)),
			}),
		),
	);

const decodeStoredRecording = (raw: StoredRecording): Happened => {
	const { probe, recorded } = StoredRecording.decode(raw);

	return [decodeProbe(probe), recordedFrom(recorded)];
};

const encodeStoredRecording = ([probe, recorded]: Happened): StoredRecording =>
	StoredRecording.encode({
		probe: encodeProbe(probe),
		recorded: storedRecorded(recorded),
	});

const decodeStoredReview = (raw: StoredReview): History => {
	const { start, recordings } = StoredReview.decode(raw);

	return History.of(
		decodeTargetUrl(start.url),
		start.pages.map((text: PageText): Page => decodePage(text)),
		recordings.map(
			(stored: StoredRecording): Happened => decodeStoredRecording(stored),
		),
	);
};

export { decodeStoredReview, encodeStoredRecording, encodeStoredStart };
