import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid } from "../../domain/errors.ts";
import type { PageStanding, Probe, Session } from "../../domain/index.ts";
import type { Answer } from "../common/answer.ts";
import { ProbeHandle } from "../common/probe-handle.ts";
import type { AckTarget } from "./ack-command.ts";
import type { PageSink } from "./probe-session.ts";
import { createSubProbeFixture } from "./sub-command-line.test-support.ts";
import { ProgressProbeReader } from "./sub-progress-command-line.ts";

const sentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";
const fixture = createSubProbeFixture();
const emptyReader = ProgressProbeReader.forHandle(ProbeHandle.from(""));

const emptyStanding: PageStanding = [[], [], { path: "a.ts", fragments: [] }];

it("page decodes the session and delivers forward steps to the sink", () => {
	const seen: Array<readonly [Session, number]> = [];
	const makeSink = (count: number): PageSink => ({
		step: (): PageSink => makeSink(count + 1),
		pageFor: (session: Session): Effect.Effect<PageStanding> => {
			seen.push([session, count]);
			return Effect.succeed(emptyStanding);
		},
	});
	const standing = Effect.runSync(
		Effect.flatMap(fixture.progress.page(["2"]), (cmd) =>
			cmd.pageOn(makeSink(0)),
		),
	);

	assert.deepEqual([seen, standing], [[[fixture.session, 2]], emptyStanding]);
});

const recordingAckTarget = (
	events: Array<readonly [string, Probe, Session]>,
): AckTarget => ({
	acceptAck: (probe: Probe, session: Session): Effect.Effect<Answer> => {
		events.push(["accept", probe, session]);
		return Effect.succeed({ remaining: [], status: "ok" });
	},
	refuseAck: (probe: Probe, session: Session): Effect.Effect<never, Answer> => {
		events.push(["refuse", probe, session]);
		return Effect.fail({ failure: "notValid" as const });
	},
});

it("ack dispatches accepted and refused sentences to the target", () => {
	const events: Array<readonly [string, Probe, Session]> = [];
	const target = recordingAckTarget(events);
	const accepted = Effect.runSync(
		Effect.flatMap(fixture.progress.ack([sentence]), (cmd) =>
			cmd.executeOn(target),
		),
	);
	const rejected = Effect.runSync(
		Effect.flip(
			Effect.flatMap(fixture.progress.ack(["I read it"]), (cmd) =>
				cmd.executeOn(target),
			),
		),
	);

	assert.deepEqual(
		[events, accepted, rejected],
		[
			[
				["accept", "Purpose", fixture.session],
				["refuse", "Purpose", fixture.session],
			],
			{ remaining: [], status: "ok" },
			{ failure: "notValid" },
		],
	);
});

it("an empty probe handle rejects progress commands as not valid", () => {
	assert.deepEqual(
		[
			Effect.runSync(Effect.flip(emptyReader.page(["1"]))),
			Effect.runSync(Effect.flip(emptyReader.ack([sentence]))),
		],
		[NotValid, NotValid],
	);
});
