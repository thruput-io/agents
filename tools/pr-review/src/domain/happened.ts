import { Effect } from "effect";
import type { Acknowledgement } from "./acknowledgement.ts";
import { Cursor } from "./cursor.ts";
import { NotAcknowledged } from "./not-acknowledged.ts";
import type { Page } from "./page.ts";
import type { Rule } from "./rule.ts";
import type { Verdict } from "./verdict.ts";

class Happened {
	private readonly heldAcknowledgements: readonly Acknowledgement[];
	private readonly heldVerdicts: readonly Verdict[];
	private readonly heldCursor: Cursor;

	private constructor(
		acknowledgements: readonly Acknowledgement[],
		verdicts: readonly Verdict[],
		cursor: Cursor,
	) {
		this.heldAcknowledgements = acknowledgements;
		this.heldVerdicts = verdicts;
		this.heldCursor = cursor;
		Object.freeze(this);
	}

	static empty(pages: readonly Page[]): Happened {
		return new Happened([], [], Cursor.of(pages));
	}

	requireAcknowledged(
		rules: readonly Rule[],
	): Effect.Effect<readonly Rule[], NotAcknowledged> {
		return Effect.succeed(rules).pipe(
			Effect.filterOrFail(
				() => this.heldAcknowledgements.length > 0,
				(): NotAcknowledged => NotAcknowledged.create(),
			),
		);
	}

	verdicts(): readonly Verdict[] {
		return this.heldVerdicts;
	}

	cursor(): Cursor {
		return this.heldCursor;
	}

	withAcknowledgement(sent: Acknowledgement): Happened {
		return new Happened(
			[...this.heldAcknowledgements, sent],
			this.heldVerdicts,
			this.heldCursor,
		);
	}

	withVerdict(verdict: Verdict): Happened {
		return new Happened(
			this.heldAcknowledgements,
			verdict.recordIn(this.heldVerdicts),
			this.heldCursor,
		);
	}

	withForward(): Happened {
		return new Happened(
			this.heldAcknowledgements,
			this.heldVerdicts,
			this.heldCursor.forward(),
		);
	}

	withBack(): Happened {
		return new Happened(
			this.heldAcknowledgements,
			this.heldVerdicts,
			this.heldCursor.back(),
		);
	}
}

export { Happened };
