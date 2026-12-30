import { Effect } from "effect";
import { z } from "zod";

interface Ledger {
	readonly isComplete: () => boolean;
}

// ok: tell-dont-ask
interface Reporter {
	clean(): Ledger;
	notApplicable(): Ledger;
}

// ok: tell-dont-ask
interface HostPort {
	readonly fetchReview: () => Effect.Effect<Ledger, Error>;
	readonly publishReview: () => Effect.Effect<Ledger, Error>;
}

// ok: tell-dont-ask
class GenuineRuleId {
	private readonly raw: string;

	private constructor(raw: string) {
		this.raw = raw;
		Object.freeze(this);
	}

	static of(raw: string): GenuineRuleId {
		return new GenuineRuleId(raw);
	}

	// ok: tell-dont-ask
	sameAs(other: GenuineRuleId): boolean {
		return this.raw === other.raw;
	}
}

// ruleid: tell-dont-ask
interface VerdictMatch<Result> {
	readonly clean: (ruleId: GenuineRuleId) => Result;
	readonly violation: (
		ruleId: GenuineRuleId,
		anchor: string,
		description: string,
	) => Result;
}

// ruleid: tell-dont-ask
interface VoidVisitor {
	clean(ruleId: GenuineRuleId): void;
	violation(ruleId: GenuineRuleId): void;
}

// ruleid: tell-dont-ask
interface CpsFormatted {
	readonly format: <Result>(render: (raw: string) => Result) => Result;
}

// ruleid: tell-dont-ask
type PositionalViolationTuple = readonly [GenuineRuleId, string, string];

// ruleid: tell-dont-ask
class ViolationByVisitor {
	private readonly ruleId: GenuineRuleId;
	private readonly anchor: string;
	private readonly description: string;

	constructor(ruleId: GenuineRuleId, anchor: string, description: string) {
		this.ruleId = ruleId;
		this.anchor = anchor;
		this.description = description;
	}

	classify<Result>(cases: VerdictMatch<Result>): Result {
		return cases.violation(this.ruleId, this.anchor, this.description);
	}
}

// ruleid: tell-dont-ask
class CleanByVisitor {
	private readonly ruleId: GenuineRuleId;

	constructor(ruleId: GenuineRuleId) {
		this.ruleId = ruleId;
	}

	classify<Result>(cases: VerdictMatch<Result>): Result {
		return cases.clean(this.ruleId);
	}
}

// ruleid: tell-dont-ask
class CpsValueWrapper {
	private readonly raw: string;

	constructor(raw: string) {
		this.raw = raw;
	}

	format<Result>(render: (text: string) => Result): Result {
		return render(this.raw);
	}
}

// ruleid: tell-dont-ask
class StoredDispatchClosure {
	private readonly dispatch: (cases: VoidVisitor) => void;

	constructor(dispatch: (cases: VoidVisitor) => void) {
		this.dispatch = dispatch;
	}

	run(cases: VoidVisitor): void {
		this.dispatch(cases);
	}
}

const frozenBag = (ruleId: GenuineRuleId) =>
	// ruleid: tell-dont-ask
	Object.freeze({
		classify: <Result>(cases: VerdictMatch<Result>): Result =>
			cases.clean(ruleId),
	});

const inlineCaseError =
	// ruleid: tell-dont-ask
	<Result>(cases: { readonly notValid: () => Result }): Result =>
		cases.notValid();

const callerViolations = (
	verdict: ViolationByVisitor,
	wrapped: CpsValueWrapper,
): readonly [boolean, string] => [
	// ruleid: no-case-dispatch-or-identity-unwrap
	verdict.classify({
		clean: () => true,
		violation: () => false,
	}),
	// ruleid: no-case-dispatch-or-identity-unwrap
	wrapped.format((raw) => raw),
];

// ok: no-case-dispatch-or-identity-unwrap
const allowedEffectTry = Effect.try({
	try: () => GenuineRuleId.of("r1"),
	catch: () => new Error("bad"),
});

// ok: no-case-dispatch-or-identity-unwrap
const AllowedZodCodec = z.codec(z.string(), z.string(), {
	decode: (s) => s,
	encode: (s) => s,
});

export type {
	CpsFormatted,
	HostPort,
	PositionalViolationTuple,
	Reporter,
	VerdictMatch,
	VoidVisitor,
};
export {
	AllowedZodCodec,
	allowedEffectTry,
	CleanByVisitor,
	CpsValueWrapper,
	callerViolations,
	frozenBag,
	GenuineRuleId,
	inlineCaseError,
	StoredDispatchClosure,
	ViolationByVisitor,
};
