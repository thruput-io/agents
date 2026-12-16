import { Effect } from "effect";
import type {
	Ledger,
	ProbeId,
	Rule,
	Verdict,
} from "../generated/domain/domain.g.ts";
import { NotAcknowledged, NotValid } from "./errors.ts";
import type { Persistence } from "./persistance.ts";
import { ProbeStanding } from "./probe-standing.ts";

const MS_PER_SECOND = 1000;

interface LedgerOps {
	acknowledged: () => Effect.Effect<void, NotAcknowledged>;
	read: () => Effect.Effect<Ledger, NotAcknowledged>;
	init: () => Effect.Effect<Ledger, NotValid>;
	report: (verdict: Verdict) => Effect.Effect<Ledger, NotAcknowledged>;
	verdicts: () => Effect.Effect<readonly Verdict[]>;
	standing: (
		remaining: readonly Rule[],
		total: number,
		maxTimeSeconds: number,
	) => Effect.Effect<ProbeStanding>;
}

const nextLedger = (ledger: Ledger, verdict: Verdict): Ledger => {
	const verdicts = [...ledger.verdicts, verdict];
	if (ledger.ackedAt === undefined) {
		return { ruleGroup: ledger.ruleGroup, verdicts };
	}
	return { ruleGroup: ledger.ruleGroup, ackedAt: ledger.ackedAt, verdicts };
};

const secondsRemainingFrom = (
	ackedAt: number | undefined,
	maxTimeSeconds: number,
): number => {
	if (ackedAt === undefined) {
		return maxTimeSeconds;
	}
	const elapsed = Math.floor((Date.now() - ackedAt) / MS_PER_SECOND);
	return Math.max(0, maxTimeSeconds - elapsed);
};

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
		return this.read().pipe(Effect.asVoid);
	}

	read(): Effect.Effect<Ledger, NotAcknowledged> {
		return Effect.tryPromise({
			try: () => this.persistence.read(this.file),
			catch: () => NotAcknowledged,
		});
	}

	init(): Effect.Effect<Ledger, NotValid> {
		return Effect.tryPromise(() =>
			this.persistence.write(this.file, {
				ruleGroup: this.ruleGroup,
				ackedAt: Date.now(),
				verdicts: [],
			}),
		).pipe(Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)));
	}

	report(verdict: Verdict): Effect.Effect<Ledger, NotAcknowledged> {
		return this.read().pipe(
			Effect.flatMap((ledger: Ledger) =>
				Effect.tryPromise({
					try: () =>
						this.persistence.write(this.file, nextLedger(ledger, verdict)),
					catch: () => NotAcknowledged,
				}),
			),
		);
	}

	verdicts(): Effect.Effect<readonly Verdict[]> {
		const empty: readonly Verdict[] = [];
		return this.read().pipe(
			Effect.map(({ verdicts }) => verdicts),
			Effect.catch(() => Effect.succeed(empty)),
		);
	}

	standing(
		remaining: readonly Rule[],
		total: number,
		maxTimeSeconds: number,
	): Effect.Effect<ProbeStanding> {
		const completed = Math.max(0, total - remaining.length);
		return this.read().pipe(
			Effect.map(({ ackedAt }) =>
				ProbeStanding.of(
					remaining,
					[completed, total],
					secondsRemainingFrom(ackedAt, maxTimeSeconds),
				),
			),
			Effect.catch(() =>
				Effect.succeed(
					ProbeStanding.of(remaining, [completed, total], maxTimeSeconds),
				),
			),
		);
	}
}

export type { LedgerOps };
export { LedgerImpl };
