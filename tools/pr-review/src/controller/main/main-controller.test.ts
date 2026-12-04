import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { Agent } from "../../domain/agent.ts";
import { Archive } from "../../domain/archive.ts";
import type { Assignment } from "../../domain/assignment.ts";
import { Change } from "../../domain/change.ts";
import type { ChangeUnpacker } from "../../domain/change-unpacker.ts";
import type { Host, NotReviewable } from "../../domain/host.ts";
import { HostError } from "../../domain/host-error.ts";
import { NoReview } from "../../domain/no-review.ts";
import { NotStarted } from "../../domain/not-started.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { Outcome } from "../../domain/posting.ts";
import type { Rule } from "../../domain/rule.ts";
import type { Rules } from "../../domain/rules.ts";
import {
	glossarySample,
	probeSample,
	ruleSample,
	sessionSample,
	taskSample,
	urlSample,
	workdirSample,
} from "../../domain/sample.test-support.ts";
import type { Session } from "../../domain/session.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type { Probes } from "../../domain/task.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";
import type { Workdir } from "../../domain/workdir.ts";
import { emptyStore } from "../common/stand-in.test-support.ts";
import { MainController } from "./main-controller.ts";

const url: TargetUrl = urlSample();
const workdir: Workdir = workdirSample();
const session: Session = sessionSample();
const purpose: Rule = ruleSample("Stated purpose");
const probes: Probes = [taskSample(probeSample("probe-1"), [purpose])];
const rules: Rules = {
	probesIn: (): Probes => probes,
	probesBeside: (): Probes => probes,
	glossary: glossarySample,
};

const emptyZip = Archive.of(new Uint8Array());

const host: Host = {
	canHandle: (to: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> =>
		Effect.succeed(to),
	getChange: (to: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.succeed({
			readArchives: () => Effect.succeed([to, emptyZip, emptyZip]),
		}),
	postReport: (): Effect.Effect<Outcome, HostError> =>
		Effect.fail(HostError.create()),
};

const unpacker: ChangeUnpacker = {
	unpack: (packaged: PackagedChange): Effect.Effect<Change, HostError> =>
		packaged
			.readArchives()
			.pipe(
				Effect.map(([target]: readonly [TargetUrl, Archive, Archive]) =>
					Change.of(target, session, []),
				),
			),
};

const agent: Agent = {
	spawn: (assignment: Assignment): Effect.Effect<Assignment> =>
		Effect.succeed(assignment),
	terminate: (assignment: Assignment): Effect.Effect<Assignment> =>
		Effect.succeed(assignment),
};

it("prepare answers the rules the review has to judge", () => {
	const controller: MainController = MainController.over({
		host,
		unpacker,
		store: emptyStore(),
		agent,
	});
	const prepared = controller
		.prepare(url, workdir, rules)
		.pipe(Effect.flatMap((started: Session) => controller.status(started)));

	assert.deepEqual(Effect.runSync(prepared).remaining(), [purpose]);
});

it("prepare spawns a sub agent for each probe", () => {
	const spawned: Assignment[] = [];
	const recording: Agent = {
		...agent,
		spawn: (assignment: Assignment): Effect.Effect<Assignment> =>
			Effect.sync((): Assignment => {
				spawned.push(assignment);

				return assignment;
			}),
	};

	Effect.runSync(
		MainController.over({
			host,
			unpacker,
			store: emptyStore(),
			agent: recording,
		}).prepare(url, workdir, rules),
	);

	assert.equal(spawned.length, 1);
});

it("prepare fails with what the host answers", () => {
	const unknownFormat: UnknownFormat = UnknownFormat.create();
	const refusing: Host = {
		...host,
		canHandle: (): Effect.Effect<TargetUrl, UnknownFormat> =>
			Effect.fail(unknownFormat),
	};
	const prepared = MainController.over({
		host: refusing,
		unpacker,
		store: emptyStore(),
		agent,
	}).prepare(url, workdir, rules);

	assert.equal(Effect.runSync(Effect.flip(prepared)), unknownFormat);
});

it("prepare fails when a sub agent is not started", () => {
	const notStarted: NotStarted = NotStarted.create();
	const stalling: Agent = {
		...agent,
		spawn: (): Effect.Effect<Assignment, NotStarted> => Effect.fail(notStarted),
	};
	const prepared = MainController.over({
		host,
		unpacker,
		store: emptyStore(),
		agent: stalling,
	}).prepare(url, workdir, rules);

	assert.equal(Effect.runSync(Effect.flip(prepared)), notStarted);
});

it("status answers how the prepared review stands", () => {
	const controller: MainController = MainController.over({
		host,
		unpacker,
		store: emptyStore(),
		agent,
	});
	const answered = controller
		.prepare(url, workdir, rules)
		.pipe(Effect.flatMap((started: Session) => controller.status(started)));

	assert.deepEqual(Effect.runSync(answered).remaining(), [purpose]);
});

it("status fails when the workdir holds no review", () => {
	const answered = MainController.over({
		host,
		unpacker,
		store: emptyStore(),
		agent,
	}).status(sessionSample());

	assert.equal(Effect.runSync(Effect.flip(answered)) instanceof NoReview, true);
});
