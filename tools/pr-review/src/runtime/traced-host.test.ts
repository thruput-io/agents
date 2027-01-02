import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { SpanStatusCode } from "@opentelemetry/api";
import type { InMemoryMetricExporter } from "@opentelemetry/sdk-metrics";
import { Effect } from "effect";
import { Archive } from "../domain/archive.ts";
import { HostError, UnknownFormat } from "../domain/errors.ts";
import type { Host, NotReviewable } from "../domain/host.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { Review } from "../domain/review.ts";
import type { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { ThreadOperation } from "../domain/thread-operation.ts";
import { WritableWorkspaceDirectory } from "../domain/writable-workspace-directory.ts";
import { isSumMetric, setupMemoryOtel } from "./otel.test-support.ts";
import { TracedHost } from "./traced-host.ts";

const sampleSession = (): Session => {
	const dir = mkdtempSync(join(tmpdir(), "unit-th-"));
	const workspace = Effect.runSync(WritableWorkspaceDirectory.from(dir));
	return workspace.sessionDir(
		TargetUrl.of("https://github.com/org/repo/pull/1"),
	);
};

const okHost = (url: TargetUrl): Host => {
	const change = PackagedChange.of(
		url,
		Archive.of(new Uint8Array()),
		Archive.of(new Uint8Array()),
	);
	return {
		getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
			Effect.succeed(change),
		applyThreadOperation: (
			op: ThreadOperation,
		): Effect.Effect<ThreadOperation, HostError | UnknownFormat> =>
			Effect.succeed(op),
		postReport: (
			_session: Session,
			review: Review,
		): Effect.Effect<Review, HostError> => Effect.succeed(review),
	};
};

const failingHost = (): Host => ({
	getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.fail(UnknownFormat),
	applyThreadOperation: (): Effect.Effect<
		ThreadOperation,
		HostError | UnknownFormat
	> => Effect.fail(HostError),
	postReport: (): Effect.Effect<Review, HostError> => Effect.fail(HostError),
});

const metricNamesFrom = (exporter: InMemoryMetricExporter): string[] =>
	exporter
		.getMetrics()
		.flatMap((rm) => rm.scopeMetrics)
		.flatMap((sm) => sm.metrics)
		.map((m) => m.descriptor.name)
		.sort();

const countOutcomesFrom = (exporter: InMemoryMetricExporter): string[] =>
	exporter
		.getMetrics()
		.flatMap((rm) => rm.scopeMetrics)
		.flatMap((sm) => sm.metrics)
		.filter(isSumMetric)
		.filter((m) => m.descriptor.name === "pr_review.host.count")
		.flatMap((m) => m.dataPoints)
		.map((dp) => String(dp.attributes["pr_review.host.outcome"]));

const invokeAllOk = async (host: Host, session: Session): Promise<void> => {
	await Effect.runPromise(host.getChange(session.targetUrl()));
	await Effect.runPromise(
		host.applyThreadOperation(ThreadOperation.none(), session),
	);
	await Effect.runPromise(host.postReport(session, Review.of([])));
};

const invokeAllFail = async (
	host: Host,
	session: Session,
): Promise<readonly [NotReviewable, HostError | UnknownFormat, HostError]> => [
	await Effect.runPromise(Effect.flip(host.getChange(session.targetUrl()))),
	await Effect.runPromise(
		Effect.flip(host.applyThreadOperation(ThreadOperation.none(), session)),
	),
	await Effect.runPromise(Effect.flip(host.postReport(session, Review.of([])))),
];

it("records ok spans and metrics for getChange, applyThreadOperation, and postReport", async () => {
	const harness = setupMemoryOtel();
	const session = sampleSession();
	await invokeAllOk(TracedHost.over(okHost(session.targetUrl())), session);
	await harness.flush();
	const recorded = harness.spans
		.getFinishedSpans()
		.map((s) => [s.name, s.status.code]);
	const names = metricNamesFrom(harness.metricsExporter);
	await harness.teardown();

	assert.deepEqual(
		[recorded, names],
		[
			[
				["host.getChange", SpanStatusCode.OK],
				["host.applyThreadOperation", SpanStatusCode.OK],
				["host.postReport", SpanStatusCode.OK],
			],
			["pr_review.host.count", "pr_review.host.duration"],
		],
	);
});

it("records error spans and error outcome metric when host calls fail", async () => {
	const harness = setupMemoryOtel();
	const session = sampleSession();
	const errors = await invokeAllFail(TracedHost.over(failingHost()), session);
	await harness.flush();
	const statuses = harness.spans.getFinishedSpans().map((s) => s.status.code);
	const outcomes = countOutcomesFrom(harness.metricsExporter);
	await harness.teardown();

	assert.deepEqual(
		[errors, statuses, outcomes],
		[
			[UnknownFormat, HostError, HostError],
			[SpanStatusCode.ERROR, SpanStatusCode.ERROR, SpanStatusCode.ERROR],
			["error", "error", "error"],
		],
	);
});
