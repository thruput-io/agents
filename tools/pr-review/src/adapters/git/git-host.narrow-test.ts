import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Acknowledgement } from "../../domain/acknowledgement.ts";
import type { Change } from "../../domain/change.ts";
import { Forward } from "../../domain/forward.ts";
import { HostError } from "../../domain/host-error.ts";
import { pageCodec } from "../../domain/page.ts";
import type { PageView } from "../../domain/page-view.ts";
import type { Outcome, Poster } from "../../domain/posting.ts";
import type { Probe } from "../../domain/probe.ts";
import {
	glossarySample,
	probeSample,
	ruleSample,
	taskSample,
	urlAt,
	workdirAt,
} from "../../domain/sample.test-support.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type { Probes } from "../../domain/task.ts";
import type { Workdir } from "../../domain/workdir.ts";
import { GitHost } from "./git-host.ts";

const mockHost = "http://localhost:8617";
const poster: Poster = {
	postReport: (_url: TargetUrl, outcome: Outcome): Effect.Effect<Outcome> =>
		Effect.succeed(outcome),
};

const emptyWorkdir = (): Workdir =>
	workdirAt(mkdtempSync(join(tmpdir(), "narrow-git-")));

const firstPageOf = (change: Change): string => {
	const probe: Probe = probeSample("probe-1");
	const probes: Probes = [taskSample(probe, [ruleSample("A rule")])];
	const review = change.review({
		probesIn: (): Probes => probes,
		probesBeside: (): Probes => probes,
		glossary: glossarySample,
	});
	const pages = review.started((_url, found) => found);

	return Effect.runSync(
		review.assignmentOf(probe).pipe(
			Effect.map((assignment) =>
				assignment
					.after(Acknowledgement.create(), pages)
					.after(Forward.create(), pages),
			),
			Effect.flatMap((assignment) => assignment.pageIn(pages)),
			Effect.flatMap((view: PageView) => pageCodec.encode(view.page())),
		),
	);
};

it("get change reads the lines a branch adds from a repository the host serves", async () => {
	const url: TargetUrl = urlAt(
		`${mockHost}/first-review.git@main..first-review`,
	);
	const change: Change = await Effect.runPromise(
		GitHost.create(poster)
			.canHandle(url)
			.pipe(
				Effect.flatMap((handled) => handled.getChange()),
				Effect.flatMap((packaged) => packaged.unpackTo(emptyWorkdir())),
			),
	);

	assert.equal(
		firstPageOf(change).includes("src/Orders/OrderService.cs:"),
		true,
	);
});

it("get change fails with a host error for a repository the host does not serve", async () => {
	const url: TargetUrl = urlAt(`${mockHost}/missing.git@main..first-review`);
	const failed = await Effect.runPromise(
		Effect.flip(
			GitHost.create(poster)
				.canHandle(url)
				.pipe(Effect.flatMap((handled) => handled.getChange())),
		),
	);

	assert.equal(failed instanceof HostError, true);
});
