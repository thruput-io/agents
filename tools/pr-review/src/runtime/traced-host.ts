import { performance } from "node:perf_hooks";
import { metrics, type Span, SpanStatusCode, trace } from "@opentelemetry/api";
import { Effect } from "effect";
import type { HostError, UnknownFormat } from "../domain/errors.ts";
import type { Host, NotReviewable } from "../domain/host.ts";
import type { PackagedChange } from "../domain/packaged-change.ts";
import type { Review } from "../domain/review.ts";
import type { Session } from "../domain/session.ts";
import type { TargetUrl } from "../domain/target-url.ts";
import type { ThreadOperation } from "../domain/thread-operation.ts";

class TracedHost implements Host {
	private readonly inner: Host;

	private constructor(inner: Host) {
		this.inner = inner;
		Object.freeze(this);
	}

	private static finishCall(
		spec: Readonly<{
			readonly operation: string;
			readonly startedMs: number;
			readonly span: Span;
			readonly outcome: string;
			readonly code: SpanStatusCode;
		}>,
	): void {
		const scope = "pr-review";
		const msPerSecond = 1000;
		const attrs = {
			"pr_review.host.operation": spec.operation,
			"pr_review.host.outcome": spec.outcome,
		};
		const elapsedSec = (performance.now() - spec.startedMs) / msPerSecond;
		const meter = metrics.getMeter(scope);
		meter
			.createHistogram("pr_review.host.duration", { unit: "s" })
			.record(elapsedSec, attrs);
		meter.createCounter("pr_review.host.count").add(1, attrs);
		spec.span.setStatus({ code: spec.code });
		spec.span.end();
	}

	private static begin(
		spec: Readonly<{ readonly operation: string }>,
	): Readonly<{
		readonly onOk: () => Effect.Effect<void>;
		readonly onFail: () => Effect.Effect<void>;
	}> {
		const startedMs = performance.now();
		const span = trace.getTracer("pr-review").startSpan(spec.operation);
		const finish = (
			result: Readonly<{
				readonly outcome: string;
				readonly code: SpanStatusCode;
			}>,
		): Effect.Effect<void> =>
			Effect.sync(() =>
				TracedHost.finishCall({
					operation: spec.operation,
					startedMs,
					span,
					outcome: result.outcome,
					code: result.code,
				}),
			);
		return Object.freeze({
			onOk: (): Effect.Effect<void> =>
				finish({ outcome: "ok", code: SpanStatusCode.OK }),
			onFail: (): Effect.Effect<void> =>
				finish({ outcome: "error", code: SpanStatusCode.ERROR }),
		});
	}

	static over(host: Host): TracedHost {
		return new TracedHost(host);
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return Effect.suspend(() => {
			const call = TracedHost.begin({ operation: "host.getChange" });
			return this.inner
				.getChange(url)
				.pipe(Effect.tap(call.onOk), Effect.tapError(call.onFail));
		});
	}

	applyThreadOperation(
		operation: ThreadOperation,
		session: Session,
	): Effect.Effect<ThreadOperation, HostError | UnknownFormat> {
		return Effect.suspend(() => {
			const call = TracedHost.begin({ operation: "host.applyThreadOperation" });
			return this.inner
				.applyThreadOperation(operation, session)
				.pipe(Effect.tap(call.onOk), Effect.tapError(call.onFail));
		});
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		return Effect.suspend(() => {
			const call = TracedHost.begin({ operation: "host.postReport" });
			return this.inner
				.postReport(session, review)
				.pipe(Effect.tap(call.onOk), Effect.tapError(call.onFail));
		});
	}
}

Object.freeze(TracedHost);

export { TracedHost };
