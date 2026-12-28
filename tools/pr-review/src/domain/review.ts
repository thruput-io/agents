import type { Verdict } from "./verdict.ts";

interface ReviewOutcome<Result> {
	readonly approve: () => Result;
	readonly requestChanges: () => Result;
}

class Review {
	private readonly allVerdicts: readonly Verdict[];

	private constructor(allVerdicts: readonly Verdict[]) {
		this.allVerdicts = Object.freeze([...allVerdicts]);
		Object.freeze(this);
	}

	static of(verdicts: readonly Verdict[]): Review {
		return new Review(verdicts);
	}

	verdicts(): readonly Verdict[] {
		return this.allVerdicts;
	}

	outcome<Result>(cases: ReviewOutcome<Result>): Result {
		let hasViolation = false;
		const detector = {
			clean: (): boolean => false,
			notApplicable: (): boolean => false,
			violation: (): void => {
				hasViolation = true;
			},
		};
		for (const verdict of this.allVerdicts) {
			verdict.deliverTo(detector);
		}
		if (hasViolation) {
			return cases.requestChanges();
		}
		return cases.approve();
	}
}

export { Review };
