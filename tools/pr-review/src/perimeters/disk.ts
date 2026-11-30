import { z } from "zod";
import { NoReview } from "../domain/no-review.ts";
import type { Probe } from "../domain/probe.ts";
import type { Recorded, Review } from "../domain/review.ts";
import { WorkdirFailed } from "../domain/workdir-failed.ts";
import type { Rulebook } from "../generated/perimeters/rulebook.g.ts";
import type { StoredPlace } from "../generated/perimeters/stored-place.g.ts";
import { StoredRecording } from "../generated/perimeters/stored-recording.g.ts";
import { StoredReview } from "../generated/perimeters/stored-review.g.ts";
import { StoredStart } from "../generated/perimeters/stored-start.g.ts";
import { jsonOf } from "./json.ts";
import { heldBy } from "./probe-session.ts";
import {
	type Recording,
	RecordingCodec,
	startedFrom,
} from "./stored-review.ts";

const StartLine = jsonOf(StoredStart);
const RecordingLine = jsonOf(StoredRecording);

const ReviewText = z.codec(z.string(), StoredReview, {
	decode: (text: string): StoredReview => {
		const [first = "", ...rest] = text.trimEnd().split("\n");

		return {
			start: StartLine.decode(first),
			recordings: rest.map(
				(line: string): StoredRecording => RecordingLine.decode(line),
			),
		};
	},
	encode: ({ start, recordings }: StoredReview): string =>
		[
			StartLine.encode(start),
			...recordings.map((recording: StoredRecording): string =>
				RecordingLine.encode(recording),
			),
		]
			.map((line: string): string => `${line}\n`)
			.join(""),
});

const placeHeldBy = (probe: Probe): StoredPlace => heldBy(probe).place;

const storedRecording = (probe: Probe, recorded: Recorded): StoredRecording =>
	RecordingCodec.encode({ probe, recorded });

const reviewFrom =
	(rulebook: Rulebook, place: StoredPlace) =>
	({ start, recordings }: StoredReview): Review =>
		recordings
			.map(
				(stored: StoredRecording): Recording => RecordingCodec.decode(stored),
			)
			.reduce(
				(review: Review, { probe, recorded }: Recording): Review =>
					review.after(probe, recorded),
				startedFrom(rulebook, place)(start),
			);

const nothingStored = (): NoReview => NoReview.create();

const notWritable = (): WorkdirFailed => WorkdirFailed.create();

export {
	nothingStored,
	notWritable,
	placeHeldBy,
	RecordingLine,
	ReviewText,
	reviewFrom,
	StartLine,
	storedRecording,
};
