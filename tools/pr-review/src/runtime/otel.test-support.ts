import { Buffer } from "node:buffer";
import { createServer, type Server } from "node:http";
import process from "node:process";
import { context, metrics, propagation, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import {
	AggregationTemporality,
	DataPointType,
	InMemoryMetricExporter,
	MeterProvider,
	type MetricData,
	PeriodicExportingMetricReader,
	type SumMetricData,
} from "@opentelemetry/sdk-metrics";
import {
	InMemorySpanExporter,
	SimpleSpanProcessor,
	TracerProvider,
} from "@opentelemetry/sdk-trace";
import { ConfigProvider, Effect } from "effect";
import { parse } from "yaml";
import type { Telemetry } from "./telemetry.ts";

const EXPORT_INTERVAL_MS = 60_000;
const HTTP_OK = 200;

interface MemoryOtelHarness {
	readonly spans: InMemorySpanExporter;
	readonly metricsExporter: InMemoryMetricExporter;
	readonly flush: () => Promise<void>;
	readonly teardown: () => Promise<void>;
}

interface OtlpSpan {
	readonly name: string;
	readonly traceId: string;
	readonly spanId: string;
	readonly parentSpanId?: string;
	readonly attributes: readonly {
		readonly key: string;
		readonly value: { readonly stringValue?: string };
	}[];
}

interface ReceivedRequest {
	readonly path: string;
	readonly body: {
		readonly resourceSpans: readonly {
			readonly scopeSpans: readonly { readonly spans: readonly OtlpSpan[] }[];
		}[];
		readonly resourceMetrics: readonly {
			readonly scopeMetrics: readonly {
				readonly metrics: readonly { readonly name: string }[];
			}[];
		}[];
	};
}

interface OtlpReceiver {
	readonly url: string;
	readonly received: ReceivedRequest[];
	readonly close: () => Promise<void>;
}

const resetOtelGlobals = (): void => {
	trace.disable();
	metrics.disable();
	context.disable();
	propagation.disable();
};

const createMemoryProviders = (): readonly [
	InMemorySpanExporter,
	TracerProvider,
	InMemoryMetricExporter,
	MeterProvider,
] => {
	const spans = new InMemorySpanExporter();
	const tracerProvider = new TracerProvider({
		spanProcessors: [new SimpleSpanProcessor({ exporter: spans })],
	});
	const metricsExporter = new InMemoryMetricExporter(
		AggregationTemporality.CUMULATIVE,
	);
	const meterProvider = new MeterProvider({
		readers: [
			new PeriodicExportingMetricReader({
				exporter: metricsExporter,
				exportIntervalMillis: EXPORT_INTERVAL_MS,
			}),
		],
	});
	return [spans, tracerProvider, metricsExporter, meterProvider];
};

const setupMemoryOtel = (): MemoryOtelHarness => {
	resetOtelGlobals();
	context.setGlobalContextManager(
		new AsyncLocalStorageContextManager().enable(),
	);
	propagation.setGlobalPropagator(new W3CTraceContextPropagator());
	const [spans, tracerProvider, metricsExporter, meterProvider] =
		createMemoryProviders();
	trace.setGlobalTracerProvider(tracerProvider);
	metrics.setGlobalMeterProvider(meterProvider);
	return {
		spans,
		metricsExporter,
		flush: async (): Promise<void> => {
			await Promise.allSettled([
				tracerProvider.forceFlush(),
				meterProvider.forceFlush(),
			]);
		},
		teardown: async (): Promise<void> => {
			await Promise.allSettled([
				tracerProvider.shutdown(),
				meterProvider.shutdown(),
			]);
			resetOtelGlobals();
		},
	};
};

const isSumMetric = (metric: MetricData): metric is SumMetricData =>
	metric.dataPointType === DataPointType.SUM;

const startOtlpReceiver = async (): Promise<OtlpReceiver> => {
	const received: ReceivedRequest[] = [];
	const server: Server = createServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on("data", (chunk: Buffer) => {
			chunks.push(chunk);
		});
		req.on("end", () => {
			received.push({
				path: String(req.url),
				body: parse(Buffer.concat(chunks).toString("utf8")),
			});
			res.writeHead(HTTP_OK, { "content-type": "application/json" });
			res.end("{}");
		});
	});
	await new Promise<void>((ready) => {
		server.listen(0, "127.0.0.1", ready);
	});
	const { port } = { port: 0, ...new Object(server.address()) };
	return {
		url: `http://127.0.0.1:${port}`,
		received,
		close: (): Promise<void> =>
			new Promise<void>((done) => {
				server.close(() => done());
			}),
	};
};

const loadTelemetry = (
	effect: Effect.Effect<Telemetry>,
	entries: readonly (readonly [string, string])[],
): Promise<Telemetry> =>
	Effect.runPromise(
		effect.pipe(
			Effect.provideService(
				ConfigProvider.ConfigProvider,
				ConfigProvider.fromEnv({ env: Object.fromEntries(entries) }),
			),
		),
	);

const setCliArgs = (args: readonly string[]): readonly string[] => {
	const saved = process.argv.slice(2);
	process.argv.splice(2, process.argv.length, ...args);
	return saved;
};

export type { OtlpSpan, ReceivedRequest };
export {
	isSumMetric,
	loadTelemetry,
	setCliArgs,
	setupMemoryOtel,
	startOtlpReceiver,
};
