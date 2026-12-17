import type {
	FileAnchor,
	LedgerAnchor,
	LineAnchor,
	Verdict,
	Violation,
} from "../generated/domain/domain.g.ts";
import { RuleId } from "./rule-id.ts";

interface OutcomeCases<Result> {
	approve: () => Result;
	requestChanges: () => Result;
}

type LineFinding = readonly [RuleId, Violation, LineAnchor];
type FileFinding = readonly [RuleId, Violation, FileAnchor];

const isLineAnchor = (anchor: LedgerAnchor): anchor is LineAnchor =>
	Object.keys(anchor).length > 1;

const isViolation = (verdict: Verdict): verdict is Violation =>
	Object.keys(verdict).length > 2;

const classify = (
	verdicts: readonly Verdict[],
): readonly [readonly LineFinding[], readonly FileFinding[]] => {
	const lineLevel: LineFinding[] = [];
	const fileLevel: FileFinding[] = [];
	for (const verdict of verdicts) {
		if (isViolation(verdict)) {
			const id = RuleId.of(verdict.ruleId);
			if (isLineAnchor(verdict.anchor)) {
				lineLevel.push([id, verdict, verdict.anchor]);
			} else {
				fileLevel.push([id, verdict, verdict.anchor]);
			}
		}
	}
	return [Object.freeze(lineLevel), Object.freeze(fileLevel)];
};

class ReviewVerdicts {
	private readonly verdicts: readonly Verdict[];
	private readonly inline: readonly LineFinding[];
	private readonly fileLevel: readonly FileFinding[];

	private constructor(
		verdicts: readonly Verdict[],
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

	static of(verdicts: readonly Verdict[]): ReviewVerdicts {
		return new ReviewVerdicts(verdicts, classify(verdicts));
	}

	outcome<Result>(cases: OutcomeCases<Result>): Result {
		if (this.inline.length + this.fileLevel.length === 0) {
			return cases.approve();
		}
		return cases.requestChanges();
	}

	lineViolations(): readonly LineFinding[] {
		return this.inline;
	}

	fileViolations(): readonly FileFinding[] {
		return this.fileLevel;
	}

	all(): readonly Verdict[] {
		return this.verdicts;
	}
}

export type { FileFinding, LineFinding };
export { isLineAnchor, isViolation, ReviewVerdicts };
