import type {
	FileAnchor,
	LineAnchor,
	Verdict,
	Violation,
} from "../generated/domain/domain.g.ts";

interface OutcomeCases<Result> {
	approve: () => Result;
	requestChanges: () => Result;
}

const isLineAnchor = (anchor: Violation["anchor"]): anchor is LineAnchor =>
	"line" in anchor && typeof anchor.line === "number";

const classify = (
	verdicts: readonly Verdict[],
): readonly [
	readonly (readonly [Violation, LineAnchor])[],
	readonly (readonly [Violation, FileAnchor])[],
] => {
	const lineLevel: (readonly [Violation, LineAnchor])[] = [];
	const fileLevel: (readonly [Violation, FileAnchor])[] = [];
	for (const verdict of verdicts) {
		if (verdict.type === "violation") {
			if (isLineAnchor(verdict.anchor)) {
				lineLevel.push([verdict, verdict.anchor]);
			} else {
				fileLevel.push([verdict, verdict.anchor]);
			}
		}
	}
	return [Object.freeze(lineLevel), Object.freeze(fileLevel)];
};

class ReviewVerdicts {
	private readonly verdicts: readonly Verdict[];
	private readonly inline: readonly (readonly [Violation, LineAnchor])[];
	private readonly fileLevel: readonly (readonly [Violation, FileAnchor])[];

	private constructor(
		verdicts: readonly Verdict[],
		[inline, fileLevel]: readonly [
			readonly (readonly [Violation, LineAnchor])[],
			readonly (readonly [Violation, FileAnchor])[],
		],
	) {
		this.verdicts = Object.freeze([...verdicts]);
		this.inline = inline;
		this.fileLevel = fileLevel;
		Object.freeze(this);
	}

	static of(verdicts: readonly Verdict[]): ReviewVerdicts {
		return new ReviewVerdicts(verdicts, classify(verdicts));
	}

	outcome<Result>(cases: OutcomeCases<Result>): Result {
		if (this.inline.length + this.fileLevel.length === 0) {
			return cases.approve();
		}
		return cases.requestChanges();
	}

	lineViolations(): readonly (readonly [Violation, LineAnchor])[] {
		return this.inline;
	}

	fileViolations(): readonly (readonly [Violation, FileAnchor])[] {
		return this.fileLevel;
	}

	all(): readonly Verdict[] {
		return this.verdicts;
	}
}

export { ReviewVerdicts };
