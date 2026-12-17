import { existsSync } from "node:fs";
import { Effect } from "effect";
import type { Ledger, ProbeId, Verdict } from "../generated/domain/domain.g.ts";
import { NotAcknowledged } from "./errors.ts";
import type { Persistence } from "./persistance.ts";

interface LedgerOps {
	acknowledged: () => Effect.Effect<void, NotAcknowledged>;
	read: () => Effect.Effect<Ledger, NotAcknowledged>;
	init: () => Effect.Effect<Ledger, NotAcknowledged>;
	report: (verdict: Verdict) => Effect.Effect<Ledger, NotAcknowledged>;
	verdicts: () => Effect.Effect<readonly Verdict[]>;
}

class LedgerImpl implements LedgerOps {
	private readonly ruleGroup: ProbeId;
	private readonly file: URL;
	private readonly persistence: Persistence;

	constructor(ruleGroup: ProbeId, file: URL, persistence: Persistence) {
		this.ruleGroup = ruleGroup;
		this.file = file;
		this.persistence = persistence;
	}

	acknowledged(): Effect.Effect<void, NotAcknowledged> {
		if (existsSync(this.file)) {
			return Effect.void;
		}
		return Effect.fail(NotAcknowledged);
	}

	read(): Effect.Effect<Ledger, NotAcknowledged> {
		return Effect.tryPromise({
			try: () => this.persistence.read(this.file),
			catch: () => NotAcknowledged,
		});
	}

	init(): Effect.Effect<Ledger, NotAcknowledged> {
		return Effect.tryPromise({
			try: () =>
				this.persistence.write(this.file, {
					ruleGroup: this.ruleGroup,
					verdicts: [],
				}),
			catch: () => NotAcknowledged,
		});
	}

	report(verdict: Verdict): Effect.Effect<Ledger, NotAcknowledged> {
		return this.read().pipe(
			Effect.flatMap(({ ruleGroup, verdicts }) =>
				Effect.tryPromise({
					try: () =>
						this.persistence.write(this.file, {
							ruleGroup,
							verdicts: [...verdicts, verdict],
						}),
					catch: () => NotAcknowledged,
				}),
			),
		);
	}

	verdicts(): Effect.Effect<readonly Verdict[]> {
		const empty: readonly Verdict[] = [];
		if (!existsSync(this.file)) {
			return Effect.succeed(empty);
		}
		return this.read().pipe(
			Effect.map(({ verdicts }) => verdicts),
			Effect.catch(() => Effect.succeed(empty)),
		);
	}
}

export type { LedgerOps };
export { LedgerImpl };
