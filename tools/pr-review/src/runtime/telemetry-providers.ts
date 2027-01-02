import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
	MeterProvider,
	PeriodicExportingMetricReader,
} from "@opentelemetry/sdk-metrics";
import { BatchSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import {
	ATTR_SERVICE_NAME,
	ATTR_SERVICE_VERSION,
} from "@opentelemetry/semantic-conventions";
import { Config, Effect, Schema } from "effect";

class TelemetryProviders {
	private readonly traces: TracerProvider;
	private readonly metricsSdk: MeterProvider;

	private constructor(traces: TracerProvider, metricsSdk: MeterProvider) {
		this.traces = traces;
		this.metricsSdk = metricsSdk;
		Object.freeze(this);
	}

	private static resolveUrl(
		cfg: Readonly<{
			readonly disabledRaw: string;
			readonly specific: string;
			readonly base: string;
			readonly signalPath: string;
		}>,
	): Readonly<{ readonly url: string }> {
		if (cfg.disabledRaw.trim() === "true") {
			return { url: "" };
		}
		if (cfg.specific.trim().length > 0) {
			return { url: cfg.specific.trim() };
		}
		let clean = cfg.base.trim();
		while (clean.endsWith("/")) {
			clean = clean.slice(0, -1);
		}
		if (clean.length > 0) {
			return { url: `${clean}/${cfg.signalPath}` };
		}
		return { url: "" };
	}

	private static traceProcessors(
		spec: Readonly<{
			readonly disabledRaw: string;
			readonly base: string;
			readonly traces: string;
		}>,
	): readonly BatchSpanProcessor[] {
		const target = TelemetryProviders.resolveUrl({
			disabledRaw: spec.disabledRaw,
			specific: spec.traces,
			base: spec.base,
			signalPath: "v1/traces",
		});
		if (target.url.length > 0) {
			return [
				new BatchSpanProcessor({
					exporter: new OTLPTraceExporter({ url: target.url }),
				}),
			];
		}
		return [];
	}

	private static metricReaders(
		spec: Readonly<{
			readonly disabledRaw: string;
			readonly base: string;
			readonly metrics: string;
		}>,
	): readonly PeriodicExportingMetricReader[] {
		const target = TelemetryProviders.resolveUrl({
			disabledRaw: spec.disabledRaw,
			specific: spec.metrics,
			base: spec.base,
			signalPath: "v1/metrics",
		});
		if (target.url.length > 0) {
			return [
				new PeriodicExportingMetricReader({
					exporter: new OTLPMetricExporter({ url: target.url }),
				}),
			];
		}
		return [];
	}

	private static buildFrom(
		spec: Readonly<{
			readonly serviceName: string;
			readonly disabledRaw: string;
			readonly base: string;
			readonly traces: string;
			readonly metrics: string;
		}>,
	): TelemetryProviders {
		const resource = resourceFromAttributes({
			[ATTR_SERVICE_NAME]: spec.serviceName,
			[ATTR_SERVICE_VERSION]: "0.0.0",
		});
		return new TelemetryProviders(
			new TracerProvider({
				resource,
				spanProcessors: [...TelemetryProviders.traceProcessors(spec)],
			}),
			new MeterProvider({
				resource,
				readers: [...TelemetryProviders.metricReaders(spec)],
			}),
		);
	}

	private static envConfig(): Config.Config<
		Readonly<{
			readonly disabledRaw: string;
			readonly base: string;
			readonly traces: string;
			readonly metrics: string;
		}>
	> {
		return Config.all({
			disabledRaw: Config.schema(Schema.String, "OTEL_SDK_DISABLED").pipe(
				Config.withDefault(""),
			),
			base: Config.schema(Schema.String, "OTEL_EXPORTER_OTLP_ENDPOINT").pipe(
				Config.withDefault(""),
			),
			traces: Config.schema(
				Schema.String,
				"OTEL_EXPORTER_OTLP_TRACES_ENDPOINT",
			).pipe(Config.withDefault("")),
			metrics: Config.schema(
				Schema.String,
				"OTEL_EXPORTER_OTLP_METRICS_ENDPOINT",
			).pipe(Config.withDefault("")),
		});
	}

	private static createFor(
		spec: Readonly<{ readonly serviceName: string }>,
	): Effect.Effect<TelemetryProviders> {
		return Effect.gen(function* loadOtelEnv() {
			return yield* TelemetryProviders.envConfig();
		}).pipe(
			Effect.orElseSucceed(() => ({
				disabledRaw: "",
				base: "",
				traces: "",
				metrics: "",
			})),
			Effect.map((loaded) =>
				TelemetryProviders.buildFrom({
					serviceName: spec.serviceName,
					...loaded,
				}),
			),
		);
	}

	static forMain(): Effect.Effect<TelemetryProviders> {
		return TelemetryProviders.createFor({ serviceName: "pr-review-tool" });
	}

	static forProbe(): Effect.Effect<TelemetryProviders> {
		return TelemetryProviders.createFor({ serviceName: "pr-review-probe" });
	}

	tracerProvider(): TracerProvider {
		return this.traces;
	}

	meterProvider(): MeterProvider {
		return this.metricsSdk;
	}
}

Object.freeze(TelemetryProviders);

export { TelemetryProviders };
