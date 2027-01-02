import { Buffer } from "node:buffer";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { type Context, propagation, ROOT_CONTEXT } from "@opentelemetry/api";
import { Config, Effect, Schema } from "effect";
import { parseDocument } from "yaml";

class TraceFile {
	private constructor() {
		Object.freeze(this);
	}

	private static envKey(
		spec: Readonly<{ readonly key: string }>,
	): Effect.Effect<string> {
		return Effect.gen(function* loadEnv() {
			return yield* Config.schema(Schema.String, spec.key).pipe(
				Config.withDefault(""),
			);
		}).pipe(Effect.orElseSucceed(() => ""));
	}

	private static readSession(
		spec: Readonly<{ readonly raw: string }>,
	): Readonly<{ readonly dir: string }> {
		const doc = parseDocument(spec.raw);
		if (doc.errors.length === 0) {
			const value = doc.get("session");
			if (typeof value === "string" && value.length > 0) {
				return { dir: value };
			}
		}
		return { dir: "" };
	}

	private static extractPair(
		spec: Readonly<{ readonly tp: string; readonly ts: string }>,
	): Context {
		const pairs: (readonly [string, string])[] = [["traceparent", spec.tp]];
		if (spec.ts.length > 0) {
			pairs.push(["tracestate", spec.ts]);
		}
		return propagation.extract(ROOT_CONTEXT, Object.fromEntries(pairs));
	}

	private static readStored(
		spec: Readonly<{ readonly sessionDir: string }>,
	): Context {
		const file = join(spec.sessionDir, "trace.txt");
		if (spec.sessionDir.length === 0 || !existsSync(file)) {
			return ROOT_CONTEXT;
		}
		const [tp, ts] = readFileSync(file, "utf8")
			.split("\n")
			.map((line) => line.trim())
			.filter((line) => line.length > 0);
		if (tp === undefined) {
			return ROOT_CONTEXT;
		}
		if (ts !== undefined) {
			return TraceFile.extractPair({ tp, ts });
		}
		return TraceFile.extractPair({ tp, ts: "" });
	}

	private static resolveForSession(
		spec: Readonly<{ readonly sessionDir: string }>,
	): Effect.Effect<Context> {
		return Effect.all({
			tp: TraceFile.envKey({ key: "TRACEPARENT" }),
			ts: TraceFile.envKey({ key: "TRACESTATE" }),
		}).pipe(
			Effect.map((env) => {
				const tp = env.tp.trim();
				if (tp.length > 0) {
					return TraceFile.extractPair({ tp, ts: env.ts.trim() });
				}
				return TraceFile.readStored({ sessionDir: spec.sessionDir });
			}),
		);
	}

	private static mainSessionDir(): Readonly<{ readonly dir: string }> {
		const [command, arg] = process.argv.slice(2);
		if (arg === undefined || arg.length === 0) {
			return { dir: "" };
		}
		if (command === "status") {
			return { dir: arg };
		}
		if (command === "dispatch") {
			return TraceFile.readSession({ raw: arg });
		}
		return { dir: "" };
	}

	private static writeTrace(
		spec: Readonly<{ readonly sessionDir: string; readonly spanCtx: Context }>,
	): void {
		const carrier: Record<string, string> = {};
		propagation.inject(spec.spanCtx, carrier);
		const entries = new Map(Object.entries(carrier));
		const lines = [
			entries.get("traceparent"),
			entries.get("tracestate"),
		].filter((part): part is string => part !== undefined && part.length > 0);
		if (lines.length > 0) {
			writeFileSync(
				join(spec.sessionDir, "trace.txt"),
				`${lines.join("\n")}\n`,
				"utf8",
			);
		}
	}

	static resolveMain(): Effect.Effect<Context> {
		return TraceFile.resolveForSession({
			sessionDir: TraceFile.mainSessionDir().dir,
		});
	}

	static resolveProbe(): Effect.Effect<Context> {
		return TraceFile.envKey({ key: "REVIEW_PROBE" }).pipe(
			Effect.flatMap((raw) => {
				let sessionDir = "";
				if (raw.trim().length > 0) {
					const parts = Buffer.from(raw.trim(), "base64url")
						.toString("utf8")
						.split("\n");
					const parsed = parts.at(1);
					if (parsed !== undefined) {
						sessionDir = parsed;
					}
				}
				return TraceFile.resolveForSession({ sessionDir });
			}),
		);
	}

	static persistFromOutput(spanCtx: Context, output: Buffer): TraceFile {
		const found = TraceFile.readSession({ raw: output.toString("utf8") });
		if (found.dir.length > 0 && existsSync(found.dir)) {
			TraceFile.writeTrace({ sessionDir: found.dir, spanCtx });
		}
		return new TraceFile();
	}
}

Object.freeze(TraceFile);

export { TraceFile };
