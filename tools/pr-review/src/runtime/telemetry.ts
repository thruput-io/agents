import { context, metrics, propagation, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { Effect } from "effect";
import { CommandSpan, type TracedRun } from "./command-span.ts";
import { TelemetryProviders } from "./telemetry-providers.ts";

class Telemetry {
	private readonly providers: TelemetryProviders;
	private readonly activeSpan: CommandSpan;

	private constructor(providers: TelemetryProviders, activeSpan: CommandSpan) {
		this.providers = providers;
		this.activeSpan = activeSpan;
		Object.freeze(this);
	}

	private static resetGlobals(): void {
		trace.disable();
		metrics.disable();
		context.disable();
		propagation.disable();
	}

	private static registerGlobals(providers: TelemetryProviders): void {
		Telemetry.resetGlobals();
		context.setGlobalContextManager(
			new AsyncLocalStorageContextManager().enable(),
		);
		propagation.setGlobalPropagator(new W3CTraceContextPropagator());
		trace.setGlobalTracerProvider(providers.tracerProvider());
		metrics.setGlobalMeterProvider(providers.meterProvider());
	}

	static forMain(): Effect.Effect<Telemetry> {
		return TelemetryProviders.forMain().pipe(
			Effect.tap((providers) =>
				Effect.sync(() => Telemetry.registerGlobals(providers)),
			),
			Effect.flatMap((providers) =>
				CommandSpan.openMain(providers).pipe(
					Effect.map((span) => new Telemetry(providers, span)),
				),
			),
		);
	}

	static forProbe(): Effect.Effect<Telemetry> {
		return TelemetryProviders.forProbe().pipe(
			Effect.tap((providers) =>
				Effect.sync(() => Telemetry.registerGlobals(providers)),
			),
			Effect.flatMap((providers) =>
				CommandSpan.openProbe(providers).pipe(
					Effect.map((span) => new Telemetry(providers, span)),
				),
			),
		);
	}

	trace(action: TracedRun): Promise<CommandSpan> {
		return this.activeSpan.run(action);
	}

	async shutdown(): Promise<Telemetry> {
		await Promise.allSettled([
			this.providers.tracerProvider().shutdown(),
			this.providers.meterProvider().shutdown(),
		]);
		Telemetry.resetGlobals();
		return this;
	}
}

Object.freeze(Telemetry);

export type { CommandSpan, TracedRun } from "./command-span.ts";
export { Telemetry };
