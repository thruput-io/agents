import { Effect } from "effect";
import type {
	Ledger as LedgerData,
	ProbeId,
	Rule,
	Rules,
	Verdict,
} from "../generated/domain/domain.g.ts";
import { NotAcknowledged, NotAssigned } from "./errors.ts";
import {
	elapsedSince,
	isAssigned,
	unjudgedIn,
	verdictsOf,
} from "./ledger-rules.ts";
import { Posting } from "./posting.ts";
import { ProbeStanding } from "./probe-standing.ts";
import type { TargetUrl } from "./target-url.ts";

class Ledger {
	private readonly targetUrl: TargetUrl;
	private readonly postingState: Posting;
	private readonly acks: Readonly<Record<string, number>>;
	private readonly byProbe: Readonly<Record<string, readonly Verdict[]>>;

	private constructor(
		[targetUrl, postingState]: readonly [TargetUrl, Posting],
		acks: Readonly<Record<string, number>>,
		byProbe: Readonly<Record<string, readonly Verdict[]>>,
	) {
		this.targetUrl = targetUrl;
		this.postingState = postingState;
		this.acks = Object.freeze({ ...acks });
		this.byProbe = Object.freeze({ ...byProbe });
		Object.freeze(this);
	}

	static prepared(targetUrl: TargetUrl): Ledger {
		return new Ledger([targetUrl, Posting.from("pending")], {}, {});
	}

	static assemble(
		state: readonly [TargetUrl, Posting],
		acks: Readonly<Record<string, number>>,
		byProbe: Readonly<Record<string, readonly Verdict[]>>,
	): Ledger {
		return new Ledger(state, acks, byProbe);
	}

	probeLedgers(): readonly (readonly [string, LedgerData])[] {
		return Object.entries(this.byProbe).map(([probe, verdicts]) => [
			probe,
			{ verdicts: [...verdicts] },
		]);
	}

	target(): TargetUrl {
		return this.targetUrl;
	}

	posting(): Posting {
		return this.postingState;
	}

	verdicts(): readonly Verdict[] {
		return Object.values(this.byProbe).flat();
	}

	unjudged(rules: Rules): readonly Rule[] {
		return unjudgedIn(rules.rules, this.verdicts());
	}

	private withProbe(
		probe: ProbeId,
		acks: Readonly<Record<string, number>>,
		verdicts: readonly Verdict[],
	): Ledger {
		return new Ledger([this.targetUrl, this.postingState], acks, {
			...this.byProbe,
			[probe]: verdicts,
		});
	}

	private withPosting(posting: Posting): Ledger {
		return new Ledger([this.targetUrl, posting], this.acks, this.byProbe);
	}

	acknowledge(probe: ProbeId, now: number): Ledger {
		if (probe in this.acks) {
			return this;
		}
		return this.withProbe(probe, { ...this.acks, [probe]: now }, []);
	}

	acknowledged(probe: ProbeId): Effect.Effect<Ledger, NotAcknowledged> {
		if (probe in this.acks) {
			return Effect.succeed(this);
		}
		return Effect.fail(NotAcknowledged);
	}

	report(
		probe: ProbeId,
		verdict: Verdict,
		rules: Rules,
	): Effect.Effect<Ledger, NotAcknowledged | NotAssigned> {
		if (!(probe in this.acks)) {
			return Effect.fail(NotAcknowledged);
		}
		if (!isAssigned(probe, verdict, rules)) {
			return Effect.fail(NotAssigned);
		}
		return Effect.succeed(
			this.withProbe(probe, this.acks, [
				...verdictsOf(this.byProbe, probe),
				verdict,
			]),
		);
	}

	posted(): Ledger {
		return this.withPosting(Posting.from("posted"));
	}

	failed(): Ledger {
		return this.withPosting(Posting.from("failed"));
	}

	whenNotPosted<E>(
		action: () => Effect.Effect<void, E>,
	): Effect.Effect<void, E> {
		return this.postingState.whenNotPosted(action);
	}

	status(probe: ProbeId, rules: Rules, maxTimeSeconds: number): ProbeStanding {
		const owned = rules.rules.filter((rule) => rule.group === probe);
		const left = unjudgedIn(owned, verdictsOf(this.byProbe, probe));
		return ProbeStanding.of(
			left,
			[Math.max(0, owned.length - left.length), owned.length],
			Math.max(0, maxTimeSeconds - elapsedSince(this.acks[probe])),
		);
	}
}

export { Ledger };
