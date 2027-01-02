import { type Context, type Span, SpanStatusCode } from "@opentelemetry/api";

class ProbeSpan {
	private readonly span: Span;
	private readonly spanCtx: Context;

	private constructor(span: Span, spanCtx: Context) {
		this.span = span;
		this.spanCtx = spanCtx;
		Object.freeze(this);
	}

	static open(span: Span, spanCtx: Context): ProbeSpan {
		return new ProbeSpan(span, spanCtx);
	}

	activeContext(): Context {
		return this.spanCtx;
	}

	finishOk(): ProbeSpan {
		this.span.setStatus({ code: SpanStatusCode.OK });
		this.span.end();
		return this;
	}

	finishError(): ProbeSpan {
		this.span.setStatus({ code: SpanStatusCode.ERROR });
		this.span.end();
		return this;
	}
}

Object.freeze(ProbeSpan);

export { ProbeSpan };
