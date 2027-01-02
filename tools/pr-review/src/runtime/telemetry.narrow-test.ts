import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { context, propagation } from "@opentelemetry/api";
import {
	loadTelemetry,
	type OtlpSpan,
	type ReceivedRequest,
	setCliArgs,
	startOtlpReceiver,
} from "./otel.test-support.ts";
import { type CommandSpan, Telemetry } from "./telemetry.ts";

const TRACEPARENT_PATTERN = /^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/u;

const collectSpans = (received: readonly ReceivedRequest[]): OtlpSpan[] =>
	received
		.filter((entry) => entry.path === "/v1/traces")
		.flatMap((entry) => entry.body.resourceSpans)
		.flatMap((rs) => rs.scopeSpans)
		.flatMap((ss) => ss.spans);

const collectMetrics = (received: readonly ReceivedRequest[]): string[] =>
	[
		...new Set(
			received
				.filter((entry) => entry.path === "/v1/metrics")
				.flatMap((entry) => entry.body.resourceMetrics)
				.flatMap((rm) => rm.scopeMetrics)
				.flatMap((sm) => sm.metrics)
				.map((m) => m.name),
		),
	].sort();

const attrOf = (span: OtlpSpan | undefined, key: string): string =>
	String(span?.attributes.find((a) => a.key === key)?.value.stringValue);

const runPrepare = async (
	endpoint: string,
	sessionDir: string,
): Promise<string> => {
	setCliArgs(["prepare", "{}"]);
	const mainTel = await loadTelemetry(Telemetry.forMain(), [
		["OTEL_EXPORTER_OTLP_ENDPOINT", endpoint],
	]);
	const carrier: Record<string, string> = {};
	await mainTel.trace({
		run: (span: CommandSpan): Promise<CommandSpan> => {
			propagation.inject(context.active(), carrier);
			return Promise.resolve(
				span.completeOk(Buffer.from(`{"session":"${sessionDir}"}\n`)),
			);
		},
	});
	await mainTel.shutdown();
	return String(new Map(Object.entries(carrier)).get("traceparent"));
};

const runPrepareAndProbe = async (
	endpoint: string,
	sessionDir: string,
): Promise<void> => {
	const tp = await runPrepare(endpoint, sessionDir);
	setCliArgs(["ack"]);
	const probeTel = await loadTelemetry(Telemetry.forProbe(), [
		["OTEL_EXPORTER_OTLP_ENDPOINT", endpoint],
		["TRACEPARENT", tp],
		[
			"REVIEW_PROBE",
			Buffer.from(`Contracts\n${sessionDir}`).toString("base64url"),
		],
	]);
	await probeTel.trace({
		run: (span: CommandSpan): Promise<CommandSpan> =>
			Promise.resolve(span.completeOk(Buffer.from('{"ok":true}\n'))),
	});
	await probeTel.shutdown();
};

const summarizeReceived = (
	received: readonly ReceivedRequest[],
): readonly (string | boolean | readonly string[])[] => {
	const spans = collectSpans(received);
	const prep = spans.find((s) => s.name === "invoke_workflow prepare");
	const tool = spans.find((s) => s.name === "execute_tool ack");
	return [
		spans.map((s) => s.name).sort(),
		tool?.traceId === prep?.traceId,
		tool?.parentSpanId === prep?.spanId,
		attrOf(tool, "gen_ai.operation.name"),
		attrOf(tool, "gen_ai.agent.name"),
		attrOf(tool, "gen_ai.tool.name"),
		collectMetrics(received),
	];
};

it("exports traces and metrics over OTLP/HTTP with cross-process TRACEPARENT parenting", async () => {
	const savedArgv = setCliArgs([]);
	const receiver = await startOtlpReceiver();
	await runPrepareAndProbe(
		receiver.url,
		mkdtempSync(join(tmpdir(), "narrow-otel-live-")),
	);
	await receiver.close();
	setCliArgs(savedArgv);

	assert.deepEqual(summarizeReceived(receiver.received), [
		["execute_tool ack", "invoke_workflow prepare"],
		true,
		true,
		"execute_tool",
		"Contracts",
		"ack",
		["pr_review.command.count", "pr_review.command.duration"],
	]);
});

const runOfflineAndDisabled = async (endpoint: string): Promise<string> => {
	setCliArgs(["-h"]);
	const offlineTel = await loadTelemetry(Telemetry.forMain(), []);
	const carrier: Record<string, string> = {};
	await offlineTel.trace({
		run: (span: CommandSpan): Promise<CommandSpan> => {
			propagation.inject(context.active(), carrier);
			return Promise.resolve(span.completeOk(Buffer.from("{}\n")));
		},
	});
	await offlineTel.shutdown();
	const disabledTel = await loadTelemetry(Telemetry.forMain(), [
		["OTEL_EXPORTER_OTLP_ENDPOINT", endpoint],
		["OTEL_SDK_DISABLED", "true"],
	]);
	await disabledTel.trace({
		run: (span: CommandSpan): Promise<CommandSpan> =>
			Promise.resolve(span.completeOk(Buffer.from("{}\n"))),
	});
	await disabledTel.shutdown();
	return String(new Map(Object.entries(carrier)).get("traceparent"));
};

it("sends zero HTTP requests in offline mode and when OTEL_SDK_DISABLED=true", async () => {
	const savedArgv = setCliArgs([]);
	const receiver = await startOtlpReceiver();
	const traceparent = await runOfflineAndDisabled(receiver.url);
	await receiver.close();
	setCliArgs(savedArgv);

	assert.deepEqual(
		[TRACEPARENT_PATTERN.test(traceparent), receiver.received.length],
		[true, 0],
	);
});
