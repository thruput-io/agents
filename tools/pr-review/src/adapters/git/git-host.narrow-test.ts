import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	AcknowledgementCodec,
	PageCodec,
	TargetUrlCodec,
} from "../../codecs/domain-codecs.ts";
import type { Change } from "../../domain/change.ts";
import { Forward } from "../../domain/forward.ts";
import { HostError } from "../../domain/host-error.ts";
import type { Page } from "../../domain/page.ts";
import type { Probe } from "../../domain/probe.ts";
import {
	probeSample,
	ruleSample,
	taskSample,
} from "../../domain/sample.test-support.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type { Probes } from "../../domain/task.ts";
import { Workdir } from "../../domain/workdir.ts";
import { GitHost } from "./git-host.ts";

const mockHost = "http://localhost:8617";
const sentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";

const emptyWorkdir = (): Workdir =>
	Effect.runSync(
		Workdir.create({ path: mkdtempSync(join(tmpdir(), "narrow-git-")) }),
	);

const firstPageOf = (change: Change): string => {
	const probe: Probe = probeSample("probe-1");
	const probes: Probes = [taskSample(probe, [ruleSample("A rule")])];
	const review = change.review({
		probesIn: (): Probes => probes,
		probesBeside: (): Probes => probes,
	});

	return Effect.runSync(
		review.assignmentOf(probe).pipe(
			Effect.map((assignment) =>
				assignment
					.after(AcknowledgementCodec.decode(sentence))
					.after(Forward.create()),
			),
			Effect.flatMap((assignment) => assignment.briefing().page()),
			Effect.map((page: Page): string => PageCodec.encode(page)),
		),
	);
};

it("get change reads the lines a branch adds from a repository the host serves", async () => {
	const url: TargetUrl = TargetUrlCodec.decode(
		`${mockHost}/first-review.git@main..first-review`,
	);
	const change: Change = await Effect.runPromise(
		GitHost.create()
			.canHandle(url)
			.pipe(
				Effect.flatMap((handled) => handled.getChange()),
				Effect.flatMap((packaged) => packaged.unpackTo(emptyWorkdir())),
			),
	);

	assert.equal(firstPageOf(change), "\tone\nfile.txt:2\ttwo");
});

it("get change fails with a host error for a repository the host does not serve", async () => {
	const url: TargetUrl = TargetUrlCodec.decode(
		`${mockHost}/missing.git@main..first-review`,
	);
	const failed = await Effect.runPromise(
		Effect.flip(
			GitHost.create()
				.canHandle(url)
				.pipe(Effect.flatMap((handled) => handled.getChange())),
		),
	);

	assert.equal(failed instanceof HostError, true);
});
