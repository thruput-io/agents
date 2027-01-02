import { Buffer } from "node:buffer";
import { performance } from "node:perf_hooks";
import process from "node:process";
import {
	type Context,
	context,
	type Span,
	SpanStatusCode,
	trace,
} from "@opentelemetry/api";
import type { MeterProvider } from "@opentelemetry/sdk-metrics";
import { Config, Effect, Schema } from "effect";
import type { TelemetryProviders } from "./telemetry-providers.ts";
import { TraceFile } from "./trace-file.ts";

interface TracedRun {
	readonly run: (span: CommandSpan) => Promise<CommandSpan>;
}

class CommandSpan {
	private readonly span: Span;
	private readonly spanCtx: Context;
	private readonly startedMs: number;
	private readonly command: string;
	private readonly agentName: string;
	private readonly persistSession: boolean;
	private readonly meterProvider: MeterProvider;

	private constructor(
		spec: Readonly<{
			readonly span: Span;
			readonly spanCtx: Context;
			readonly command: string;
			readonly agentName: string;
			readonly persistSession: boolean;
			readonly meterProvider: MeterProvider;
		}>,
	) {
		this.span = spec.span;
		this.spanCtx = spec.spanCtx;
		this.startedMs = performance.now();
		this.command = spec.command;
		this.agentName = spec.agentName;
		this.persistSession = spec.persistSession;
		this.meterProvider = spec.meterProvider;
		Object.freeze(this);
	}

	private static commandName(): Readonly<{ readonly name: string }> {
		const [cmd] = process.argv.slice(2);
		if (cmd !== undefined && cmd.length > 0) {
			return { name: cmd };
		}
		return { name: "unknown" };
	}

	private static readProbeName(): Effect.Effect<string> {
		return Effect.gen(function* loadProbe() {
			return yield* Config.schema(Schema.String, "REVIEW_PROBE").pipe(
				Config.withDefault(""),
			);
		}).pipe(
			Effect.orElseSucceed(() => ""),
			Effect.map((raw) => {
				if (raw.trim().length === 0) {
					return "unknown";
				}
				const [probeId] = Buffer.from(raw.trim(), "base64url")
					.toString("utf8")
					.split("\n");
				if (probeId !== undefined && probeId.length > 0) {
					return probeId;
				}
				return "unknown";
			}),
		);
	}

	private recordMetrics(spec: Readonly<{ readonly exitCode: number }>): void {
		const pairs: (readonly [string, string | number])[] = [
			["pr_review.command", this.command],
			["pr_review.exit_code", spec.exitCode],
		];
		if (this.agentName.length > 0) {
			pairs.push(["gen_ai.agent.name", this.agentName]);
		}
		const attrs = Object.fromEntries(pairs);
		const msPerSecond = 1000;
		const meter = this.meterProvider.getMeter("pr-review");
		const elapsedSec = (performance.now() - this.startedMs) / msPerSecond;
		meter
			.createHistogram("pr_review.command.duration", { unit: "s" })
			.record(elapsedSec, attrs);
		meter.createCounter("pr_review.command.count").add(1, attrs);
	}

	private finish(
		spec: Readonly<{
			readonly exitCode: number;
			readonly statusCode: SpanStatusCode;
			readonly output: Buffer;
		}>,
	): CommandSpan {
		this.span.setAttribute("pr_review.exit_code", spec.exitCode);
		this.span.setAttribute("pr_review.stdout_bytes", spec.output.byteLength);
		this.span.setStatus({ code: spec.statusCode });
		if (this.persistSession && spec.exitCode === 0) {
			TraceFile.persistFromOutput(this.spanCtx, spec.output);
		}
		this.recordMetrics({ exitCode: spec.exitCode });
		this.span.end();
		return this;
	}

	static openMain(providers: TelemetryProviders): Effect.Effect<CommandSpan> {
		return TraceFile.resolveMain().pipe(
			Effect.map((parentCtx) => {
				const command = CommandSpan.commandName().name;
				const span = providers
					.tracerProvider()
					.getTracer("pr-review")
					.startSpan(
						`invoke_workflow ${command}`,
						{
							attributes: {
								"gen_ai.operation.name": "invoke_workflow",
								"gen_ai.workflow.name": "pr-review",
								"pr_review.command": command,
							},
						},
						parentCtx,
					);
				return new CommandSpan({
					span,
					spanCtx: trace.setSpan(parentCtx, span),
					command,
					agentName: "",
					persistSession: command === "prepare",
					meterProvider: providers.meterProvider(),
				});
			}),
		);
	}

	static openProbe(providers: TelemetryProviders): Effect.Effect<CommandSpan> {
		return Effect.all({
			parentCtx: TraceFile.resolveProbe(),
			agentName: CommandSpan.readProbeName(),
		}).pipe(
			Effect.map((loaded) => {
				const command = CommandSpan.commandName().name;
				const tracer = providers.tracerProvider().getTracer("pr-review");
				const attributes = {
					"gen_ai.operation.name": "execute_tool",
					"gen_ai.agent.name": loaded.agentName,
					"gen_ai.tool.name": command,
				};
				const span = tracer.startSpan(
					`execute_tool ${command}`,
					{ attributes },
					loaded.parentCtx,
				);
				return new CommandSpan({
					span,
					spanCtx: trace.setSpan(loaded.parentCtx, span),
					command,
					agentName: loaded.agentName,
					persistSession: false,
					meterProvider: providers.meterProvider(),
				});
			}),
		);
	}

	run(action: TracedRun): Promise<CommandSpan> {
		return context.with(this.spanCtx, () => action.run(this));
	}

	completeOk(output: Buffer): CommandSpan {
		return this.finish({ exitCode: 0, statusCode: SpanStatusCode.OK, output });
	}

	completeFailure(output: Buffer): CommandSpan {
		return this.finish({
			exitCode: 1,
			statusCode: SpanStatusCode.ERROR,
			output,
		});
	}
}

Object.freeze(CommandSpan);

export type { TracedRun };
export { CommandSpan };
