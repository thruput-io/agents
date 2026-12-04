import { Effect } from "effect";
import { Cursor } from "./cursor.ts";
import type { Forward } from "./forward.ts";
import type { NoPage } from "./no-page.ts";
import { NotAcknowledged } from "./not-acknowledged.ts";
import type { Page } from "./page.ts";
import type { PageView } from "./page-view.ts";
import type { Probe } from "./probe.ts";
import type { Verdict } from "./verdict.ts";

type ProbeSnapshot = readonly [Probe, ProbeProgress];

class ProbeProgress {
	private readonly heldCursor: Cursor | undefined;
	private readonly heldVerdicts: readonly Verdict[];

	private constructor(
		cursor: Cursor | undefined,
		verdicts: readonly Verdict[],
	) {
		this.heldCursor = cursor;
		this.heldVerdicts = verdicts;
		Object.freeze(this);
	}

	static unacknowledged(): ProbeProgress {
		return new ProbeProgress(undefined, []);
	}

	static acknowledged(
		steps: readonly Forward[],
		verdicts: readonly Verdict[],
	): ProbeProgress {
		return new ProbeProgress(Cursor.at(steps), verdicts);
	}

	requireAcknowledged<Value>(
		value: Value,
	): Effect.Effect<Value, NotAcknowledged> {
		if (this.heldCursor === undefined) {
			return Effect.fail(NotAcknowledged.create());
		}

		return Effect.succeed(value);
	}

	pageIn(
		pages: readonly Page[],
	): Effect.Effect<PageView, NotAcknowledged | NoPage> {
		if (this.heldCursor === undefined) {
			return Effect.fail(NotAcknowledged.create());
		}

		return this.heldCursor.pageIn(pages);
	}

	verdicts(): readonly Verdict[] {
		return this.heldVerdicts;
	}

	withAcknowledgement(): ProbeProgress {
		if (this.heldCursor !== undefined) {
			return this;
		}

		return new ProbeProgress(Cursor.start(), []);
	}

	withVerdict(verdict: Verdict): ProbeProgress {
		if (this.heldCursor === undefined) {
			return this;
		}

		return new ProbeProgress(
			this.heldCursor,
			verdict.recordIn(this.heldVerdicts),
		);
	}

	withForward(pages: readonly Page[]): ProbeProgress {
		if (this.heldCursor === undefined) {
			return this;
		}

		return new ProbeProgress(this.heldCursor.forward(pages), this.heldVerdicts);
	}

	withBack(): ProbeProgress {
		if (this.heldCursor === undefined) {
			return this;
		}

		return new ProbeProgress(this.heldCursor.back(), this.heldVerdicts);
	}

	fold<Result>(
		onUnacknowledged: () => Result,
		onAcknowledged: (
			steps: readonly Forward[],
			verdicts: readonly Verdict[],
		) => Result,
	): Result {
		if (this.heldCursor === undefined) {
			return onUnacknowledged();
		}

		return onAcknowledged(this.heldCursor.steps(), this.heldVerdicts);
	}
}

export type { ProbeSnapshot };
export { ProbeProgress };
