import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Change } from "../../domain/change.ts";
import { NoReview } from "../../domain/no-review.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Review } from "../../domain/review.ts";
import type { Rule } from "../../domain/rule.ts";
import { ruleSample, urlSample } from "../../domain/sample.test-support.ts";
import { Session } from "../../domain/session.ts";
import { Verdict } from "../../domain/verdict.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import { probeIn } from "../../perimeters/probe-session.ts";
import {
	purposeRules,
	purposeRulesAfterTheFirst,
} from "../../perimeters/rulebook.test-support.ts";
import { tasksOf } from "../../perimeters/rulebook.ts";
import { sessionAt } from "../../perimeters/session.test-support.ts";
import { prepareDto } from "../../perimeters/session.ts";
import { RuleCodec } from "../../perimeters/values.ts";
import { diskStore } from "./disk-store.ts";

const purpose: Rule = ruleSample("Stated purpose");
const emptyDirectory = (): string =>
	mkdtempSync(join(tmpdir(), "narrow-disk-"));
const probeOf = (directory: string): Probe =>
	probeIn(sessionAt(directory), "purpose");
const reviewOf = (probe: Probe): Review =>
	Change.of(urlSample(), []).review(tasksOf(probe));

it("a review saved on disk and appended to is read back by a store that starts later", async () => {
	const directory = emptyDirectory();
	const probe = probeOf(directory);
	const workdir = sessionAt(directory);

	await Effect.runPromise(diskStore.save(workdir, reviewOf(probe)));
	await Effect.runPromise(diskStore.append(probe, Verdict.on(purpose)));
	const found = await Effect.runPromise(diskStore.inWorkdir(workdir));

	assert.deepEqual(
		found
			.status()
			.remaining.map((rule: Rule): string => RuleCodec.encode(rule)),
		purposeRulesAfterTheFirst,
	);
});

it("an empty directory holds no review", async () => {
	const missing = await Effect.runPromise(
		Effect.flip(diskStore.inWorkdir(sessionAt(emptyDirectory()))),
	);

	assert.equal(missing instanceof NoReview, true);
});

it("a review is saved in the directory the store created for it", async () => {
	const chosen = emptyDirectory();
	const session = await Effect.runPromise(
		diskStore
			.created(
				prepareDto({
					url: "https://host.test/change",
					workdir: chosen,
				}).toDomain().workdir,
			)
			.pipe(Effect.map(Session.in)),
	);

	await Effect.runPromise(diskStore.save(session, reviewOf(probeOf(chosen))));

	const kept = await Effect.runPromise(diskStore.inWorkdir(session));

	assert.deepEqual(
		kept.status().remaining.map((rule: Rule): string => RuleCodec.encode(rule)),
		purposeRules,
	);
});

it("a review cannot be saved where a file is in the way of its directory", async () => {
	const directory = join(emptyDirectory(), "taken");

	writeFileSync(directory, "a file");

	const failed = await Effect.runPromise(
		Effect.flip(
			diskStore.save(
				sessionAt(join(directory, "below")),
				reviewOf(probeOf(directory)),
			),
		),
	);

	assert.deepEqual(failed, WorkdirFailed.create());
});

it("a probe finds its assignment in the directory it leads to", async () => {
	const directory = emptyDirectory();
	const probe = probeOf(directory);

	await Effect.runPromise(
		diskStore.save(sessionAt(directory), reviewOf(probe)),
	);

	const assignment = await Effect.runPromise(diskStore.ofProbe(probe));

	assert.deepEqual(
		assignment
			.ledger()
			.remaining.map((rule: Rule): string => RuleCodec.encode(rule)),
		purposeRules,
	);
});

it("a probe the review does not know appends nothing", async () => {
	const directory = emptyDirectory();
	const session = sessionAt(directory);

	await Effect.runPromise(
		diskStore.save(session, reviewOf(probeOf(directory))),
	);

	const saved = readFileSync(join(directory, "review.jsonl"), "utf8");
	const missing = await Effect.runPromise(
		Effect.flip(
			diskStore.append(probeIn(session, "types"), Verdict.on(purpose)),
		),
	);

	assert.deepEqual(
		[
			missing instanceof NoReview,
			readFileSync(join(directory, "review.jsonl"), "utf8"),
		],
		[true, saved],
	);
});
