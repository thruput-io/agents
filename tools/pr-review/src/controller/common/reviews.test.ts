import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { CreatedDir } from "../../domain/created-dir.ts";
import { type Happened, History } from "../../domain/history.ts";
import type { HistoryStore } from "../../domain/history-store.ts";
import { NoReview } from "../../domain/no-review.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Recorded, Review } from "../../domain/review.ts";
import type { ReviewStore } from "../../domain/review-store.ts";
import {
	createdSample,
	pageSample,
	probeSample,
	ruleSample,
	sessionSample,
	taskSample,
	urlSample,
} from "../../domain/sample.test-support.ts";
import type { Session } from "../../domain/session.ts";
import type { Probes } from "../../domain/task.ts";
import type { TaskSource } from "../../domain/task-source.ts";
import { Verdict } from "../../domain/verdict.ts";
import { reviewStoreOver } from "./reviews.ts";

const probe = probeSample("probe-1");
const purpose = ruleSample("Stated purpose");
const unused = ruleSample("Delete unused");
const probes: Probes = [taskSample(probe, [purpose, unused])];

const tasks: TaskSource = {
	probesIn: (): Effect.Effect<Probes> => Effect.succeed(probes),
	probesBeside: (): Effect.Effect<Probes> => Effect.succeed(probes),
};

const historyOf = (recorded: readonly Recorded[]): History =>
	History.of(
		urlSample(),
		[pageSample()],
		recorded.map((entry: Recorded): Happened => [probe, entry]),
	);

const keeping = (recorded: Recorded[]): HistoryStore => ({
	created: (): Effect.Effect<CreatedDir> => Effect.succeed(createdSample()),
	save: (_session: Session, review: Review): Effect.Effect<Review> =>
		Effect.succeed(review),
	inWorkdir: (): Effect.Effect<History> => Effect.succeed(historyOf(recorded)),
	ofProbe: (): Effect.Effect<History> => Effect.succeed(historyOf(recorded)),
	append: (_probe: Probe, entry: Recorded): Effect.Effect<History> =>
		Effect.sync((): History => {
			recorded.push(entry);

			return historyOf(recorded);
		}),
});

const storeOver = (recorded: Recorded[]): ReviewStore =>
	reviewStoreOver(keeping(recorded), tasks);

it("a review in a session has every rule of its probes left when nothing is recorded", async () => {
	const review = await Effect.runPromise(
		storeOver([]).inWorkdir(sessionSample()),
	);

	assert.deepEqual(review.status().remaining, [purpose, unused]);
});

it("a review in a session has the rules left that no recorded verdict is on", async () => {
	const review = await Effect.runPromise(
		storeOver([Verdict.on(purpose)]).inWorkdir(sessionSample()),
	);

	assert.deepEqual(review.status().remaining, [unused]);
});

it("a probe finds its assignment with the rules of its task", async () => {
	const assignment = await Effect.runPromise(storeOver([]).ofProbe(probe));

	assert.deepEqual(assignment.ledger().remaining, [purpose, unused]);
});

it("what is appended for a probe is applied to the review that is answered", async () => {
	const review = await Effect.runPromise(
		storeOver([]).append(probe, Verdict.on(purpose)),
	);

	assert.deepEqual(review.status().remaining, [unused]);
});

it("a probe the review does not know appends nothing", async () => {
	const recorded: Recorded[] = [];
	const missing = await Effect.runPromise(
		Effect.flip(
			storeOver(recorded).append(probeSample("probe-2"), Verdict.on(purpose)),
		),
	);

	assert.deepEqual([missing, recorded], [NoReview.create(), []]);
});
