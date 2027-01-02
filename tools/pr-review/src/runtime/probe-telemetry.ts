import { context, metrics, trace } from "@opentelemetry/api";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import { ProbeSpan } from "./probe-span.ts";

class ProbeTelemetry {
	private constructor() {
		Object.freeze(this);
	}

	private static startEvent(
		spec: Readonly<{ readonly eventName: string; readonly probe: ProbeId }>,
	): ProbeSpan {
		const scope = "pr-review";
		const attrs = {
			"pr_review.event": spec.eventName,
			"gen_ai.agent.name": spec.probe,
		};
		metrics
			.getMeter(scope)
			.createCounter("pr_review.probe.lifecycle.count")
			.add(1, attrs);
		const parentCtx = context.active();
		const span = trace
			.getTracer(scope)
			.startSpan(spec.eventName, { attributes: attrs }, parentCtx);
		return ProbeSpan.open(span, trace.setSpan(parentCtx, span));
	}

	static recordAck(probe: ProbeId): ProbeTelemetry {
		ProbeTelemetry.startEvent({ eventName: "probe.ack", probe }).finishOk();
		return new ProbeTelemetry();
	}

	static recordTimeout(probe: ProbeId): ProbeTelemetry {
		ProbeTelemetry.startEvent({ eventName: "probe.timeout", probe }).finishOk();
		return new ProbeTelemetry();
	}

	static startSpawn(probe: ProbeId): ProbeSpan {
		return ProbeTelemetry.startEvent({ eventName: "probe.spawn", probe });
	}

	static startRespawn(probe: ProbeId): ProbeSpan {
		return ProbeTelemetry.startEvent({ eventName: "probe.respawn", probe });
	}
}

Object.freeze(ProbeTelemetry);

export { ProbeTelemetry };
