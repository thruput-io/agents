import type { FileFinding, LineFinding, VerdictState } from "./verdict.ts";

interface OutcomeCases<Result> {
	approve: () => Result;
	requestChanges: () => Result;
}

const classify = (
	verdicts: readonly VerdictState[],
): readonly [readonly LineFinding[], readonly FileFinding[]] => {
	const lineLevel: LineFinding[] = [];
	const fileLevel: FileFinding[] = [];
	for (const verdict of verdicts) {
		verdict.collectInto(lineLevel, fileLevel);
	}
	return [Object.freeze(lineLevel), Object.freeze(fileLevel)];
};

class ReviewVerdicts {
	private readonly verdicts: readonly VerdictState[];
	private readonly inline: readonly LineFinding[];
	private readonly fileLevel: readonly FileFinding[];

	private constructor(
		verdicts: readonly VerdictState[],
		[inline, fileLevel]: readonly [
			readonly LineFinding[],
			readonly FileFinding[],
		],
	) {
		this.verdicts = Object.freeze([...verdicts]);
		this.inline = inline;
		this.fileLevel = fileLevel;
		Object.freeze(this);
	}

	static of(verdicts: readonly VerdictState[]): ReviewVerdicts {
		return new ReviewVerdicts(verdicts, classify(verdicts));
	}

	outcome<Result>(cases: OutcomeCases<Result>): Result {
		if (this.inline.length === 0 && this.fileLevel.length === 0) {
			return cases.approve();
		}
		return cases.requestChanges();
	}

	all(): readonly VerdictState[] {
		return this.verdicts;
	}

	lineViolations(): readonly LineFinding[] {
		return this.inline;
	}

	fileViolations(): readonly FileFinding[] {
		return this.fileLevel;
	}
}

export type { FileFinding, LineFinding } from "./verdict.ts";
export { ReviewVerdicts };
