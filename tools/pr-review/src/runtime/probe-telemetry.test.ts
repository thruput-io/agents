import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import {
	context,
	propagation,
	ROOT_CONTEXT,
	SpanStatusCode,
} from "@opentelemetry/api";
import type { InMemoryMetricExporter } from "@opentelemetry/sdk-metrics";
import { Duration, Effect } from "effect";
import { parse } from "yaml";
import { DirectoryPath } from "../domain/directory-path.ts";
import { DomainModel } from "../domain/domain-model.ts";
import { DomainPermissions } from "../domain/domain-permissions.ts";
import { LaunchPlan } from "./launch-plan.ts";
import { LaunchSession } from "./launch-session.ts";
import { isSumMetric, setupMemoryOtel } from "./otel.test-support.ts";
import { ProbeTelemetry } from "./probe-telemetry.ts";
import { SpawnTemplate } from "./spawn-template.ts";

const MAX_TIME = 300;
const TRACE_REPEATS = 8;
const SPAN_REPEATS = 4;
const TRACE_ID = "1234".repeat(TRACE_REPEATS);
const PARENT_SPAN_ID = "1234".repeat(SPAN_REPEATS);
const SAMPLE_PARENT = `00-${TRACE_ID}-${PARENT_SPAN_ID}-01`;
const SAMPLE_STATE = "vendor=probe";

const TEMPLATE = SpawnTemplate.from({
	template: ["probe-runner", "--m", "<model>"],
	models: { fast: "haiku", reasoning: "sonnet" },
	permissions: { "review-tool": ["run"], "repo-read": [], web: [] },
});

const lifecyclePointsFrom = (
	exporter: InMemoryMetricExporter,
): readonly (readonly [string, string, number])[] =>
	exporter
		.getMetrics()
		.flatMap((rm) => rm.scopeMetrics)
		.flatMap((sm) => sm.metrics)
		.filter(isSumMetric)
		.filter((m) => m.descriptor.name === "pr_review.probe.lifecycle.count")
		.flatMap((m) => m.dataPoints)
		.map((dp) => [
			String(dp.attributes["pr_review.event"]),
			String(dp.attributes["gen_ai.agent.name"]),
			dp.value,
		]);

it("records spans and counters for probe.spawn, probe.ack, probe.timeout, and probe.respawn", async () => {
	const harness = setupMemoryOtel();
	ProbeTelemetry.startSpawn("Contracts").finishOk();
	ProbeTelemetry.recordAck("Contracts");
	ProbeTelemetry.recordTimeout("Contracts");
	ProbeTelemetry.startRespawn("Contracts").finishError();
	await harness.flush();
	const recorded = harness.spans
		.getFinishedSpans()
		.map((s) => [s.name, s.status.code]);
	const points = lifecyclePointsFrom(harness.metricsExporter);
	await harness.teardown();

	assert.deepEqual(
		[recorded, points],
		[
			[
				["probe.spawn", SpanStatusCode.OK],
				["probe.ack", SpanStatusCode.OK],
				["probe.timeout", SpanStatusCode.OK],
				["probe.respawn", SpanStatusCode.ERROR],
			],
			[
				["probe.spawn", "Contracts", 1],
				["probe.ack", "Contracts", 1],
				["probe.timeout", "Contracts", 1],
				["probe.respawn", "Contracts", 1],
			],
		],
	);
});

const stageWithContext = (rawDir: string): void => {
	const sessionDir = Effect.runSync(DirectoryPath.from(rawDir));
	const probeBin = Effect.runSync(DirectoryPath.from("/dist/probe.mjs"));
	const session = Effect.runSync(
		LaunchSession.create(sessionDir, probeBin, Duration.seconds(MAX_TIME)),
	);
	const parentCtx = propagation.extract(ROOT_CONTEXT, {
		traceparent: SAMPLE_PARENT,
		tracestate: SAMPLE_STATE,
	});
	const plan = context.with(parentCtx, () =>
		Effect.runSync(
			LaunchPlan.planner(session, TEMPLATE).plan(
				"Contracts",
				DomainPermissions.of(["review-tool"]),
				DomainModel.from("fast"),
			),
		),
	);
	Effect.runSync(plan.stage());
};

it("injects active TRACEPARENT and TRACESTATE into LaunchCommand env when span is active", async () => {
	const harness = setupMemoryOtel();
	const rawDir = mkdtempSync(join(tmpdir(), "unit-launch-trace-"));
	stageWithContext(rawDir);
	await harness.teardown();
	const stored = parse(
		readFileSync(join(rawDir, "Contracts", "plan.yaml"), "utf8"),
	);

	assert.deepEqual(
		[stored.env.TRACEPARENT, stored.env.TRACESTATE],
		[SAMPLE_PARENT, SAMPLE_STATE],
	);
});
