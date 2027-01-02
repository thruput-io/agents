import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { context, propagation, trace } from "@opentelemetry/api";
import { loadTelemetry, setCliArgs } from "./otel.test-support.ts";
import { type CommandSpan, Telemetry } from "./telemetry.ts";

const TRACE_REPEATS = 8;
const SPAN_REPEATS = 4;
const TRACE_ID = "1234".repeat(TRACE_REPEATS);
const PARENT_SPAN_ID = "1234".repeat(SPAN_REPEATS);
const SAMPLE_PARENT = `00-${TRACE_ID}-${PARENT_SPAN_ID}-01`;
const SAMPLE_STATE = "vendor=opaque";
const TRACEPARENT_PATTERN = /^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/u;

const readActiveTrace = (): ReadonlyMap<string, string> => {
	const carrier: Record<string, string> = {};
	propagation.inject(context.active(), carrier);
	return new Map(Object.entries(carrier));
};

const runMain = async (
	args: readonly string[],
	entries: readonly (readonly [string, string])[],
	finish: (span: CommandSpan) => CommandSpan,
): Promise<ReadonlyMap<string, string>> => {
	const saved = setCliArgs(args);
	const telemetry = await loadTelemetry(Telemetry.forMain(), entries);
	let active: ReadonlyMap<string, string> = new Map();
	await telemetry.trace({
		run: (span: CommandSpan): Promise<CommandSpan> => {
			active = readActiveTrace();
			return Promise.resolve(finish(span));
		},
	});
	await telemetry.shutdown();
	setCliArgs(saved);
	return active;
};

it("generates a valid W3C traceparent offline and persists trace.txt on prepare", async () => {
	const sessionDir = mkdtempSync(join(tmpdir(), "unit-otel-prep-"));
	const payload = Buffer.from(`{"session":"${sessionDir}"}\n`, "utf8");
	const active = await runMain(["prepare", "{}"], [], (span) =>
		span.completeOk(payload),
	);
	const stored = readFileSync(join(sessionDir, "trace.txt"), "utf8").trim();

	assert.deepEqual(
		[TRACEPARENT_PATTERN.test(String(active.get("traceparent"))), stored],
		[true, active.get("traceparent")],
	);
});

it("reloads trace.txt on dispatch and status when TRACEPARENT env is absent", async () => {
	const sessionDir = mkdtempSync(join(tmpdir(), "unit-otel-reload-"));
	writeFileSync(
		join(sessionDir, "trace.txt"),
		`${SAMPLE_PARENT}\n${SAMPLE_STATE}\n`,
		"utf8",
	);
	const dispActive = await runMain(
		["dispatch", `{"session":"${sessionDir}"}`],
		[],
		(span) => span.completeOk(Buffer.from("{}\n", "utf8")),
	);
	const statusActive = await runMain(["status", sessionDir], [], (span) =>
		span.completeFailure(Buffer.from('{"failure":"notValid"}\n', "utf8")),
	);

	assert.deepEqual(
		[
			String(dispActive.get("traceparent")).startsWith(`00-${TRACE_ID}-`),
			dispActive.get("tracestate"),
			String(statusActive.get("traceparent")).startsWith(`00-${TRACE_ID}-`),
			statusActive.get("tracestate"),
		],
		[true, SAMPLE_STATE, true, SAMPLE_STATE],
	);
});

it("normalizes uppercase TRACEPARENT and TRACESTATE for probe commands", async () => {
	const saved = setCliArgs(["instructions"]);
	const telemetry = await loadTelemetry(Telemetry.forProbe(), [
		["TRACEPARENT", SAMPLE_PARENT],
		["TRACESTATE", SAMPLE_STATE],
		["REVIEW_PROBE", Buffer.from("Contracts\n/tmp/s").toString("base64url")],
	]);
	let active: ReadonlyMap<string, string> = new Map();
	let spanTraceId = "";
	await telemetry.trace({
		run: (span: CommandSpan): Promise<CommandSpan> => {
			active = readActiveTrace();
			spanTraceId = String(trace.getActiveSpan()?.spanContext().traceId);
			return Promise.resolve(span.completeOk(Buffer.from('{"ok":true}\n')));
		},
	});
	await telemetry.shutdown();
	setCliArgs(saved);

	assert.deepEqual(
		[spanTraceId, active.get("tracestate")],
		[TRACE_ID, SAMPLE_STATE],
	);
});

it("honors OTEL_SDK_DISABLED=true without throwing and resolves shutdown cleanly", async () => {
	const sessionDir = mkdtempSync(join(tmpdir(), "unit-otel-disabled-"));
	const active = await runMain(
		["-h"],
		[
			["OTEL_SDK_DISABLED", "true"],
			["OTEL_EXPORTER_OTLP_ENDPOINT", "http://127.0.0.1:1"],
		],
		(span) => span.completeOk(Buffer.from("{}\n", "utf8")),
	);

	assert.deepEqual(
		[
			TRACEPARENT_PATTERN.test(String(active.get("traceparent"))),
			existsSync(join(sessionDir, "trace.txt")),
		],
		[true, false],
	);
});
