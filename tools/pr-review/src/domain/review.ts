import type { RuleId } from "./rule-id.ts";
import type {
	ValidAnchor,
	ValidFileAnchor,
	ValidLineAnchor,
} from "./surface.ts";
import type { Description, Verdict } from "./verdict.ts";

type LineViolation = readonly [RuleId, ValidLineAnchor, Description];
type FileViolation = readonly [RuleId, ValidFileAnchor, Description];

interface ReviewOutcome<Result> {
	readonly approve: () => Result;
	readonly requestChanges: () => Result;
}

interface Review {
	readonly verdicts: () => readonly Verdict[];
	readonly outcome: <Result>(cases: ReviewOutcome<Result>) => Result;
	readonly lineViolations: () => readonly LineViolation[];
	readonly fileViolations: () => readonly FileViolation[];
}

const ignoreVerdict = (ruleId: RuleId): RuleId => ruleId;

const collectViolation =
	(lines: LineViolation[], files: FileViolation[]) =>
	(ruleId: RuleId, anchor: ValidAnchor, description: Description): RuleId => {
		anchor.classify({
			line: (lineAnchor: ValidLineAnchor): void => {
				lines.push([ruleId, lineAnchor, description]);
			},
			file: (fileAnchor: ValidFileAnchor): void => {
				files.push([ruleId, fileAnchor, description]);
			},
		});
		return ruleId;
	};

class ReviewImpl implements Review {
	private readonly allVerdicts: readonly Verdict[];
	private readonly lines: readonly LineViolation[];
	private readonly files: readonly FileViolation[];

	private constructor(
		allVerdicts: readonly Verdict[],
		lines: readonly LineViolation[],
		files: readonly FileViolation[],
	) {
		this.allVerdicts = Object.freeze([...allVerdicts]);
		this.lines = Object.freeze([...lines]);
		this.files = Object.freeze([...files]);
		Object.freeze(this);
	}

	static of(verdicts: readonly Verdict[]): Review {
		const lines: LineViolation[] = [];
		const files: FileViolation[] = [];
		const collect = collectViolation(lines, files);
		for (const verdict of verdicts) {
			verdict.classify({
				clean: ignoreVerdict,
				notApplicable: ignoreVerdict,
				violation: collect,
			});
		}
		return new ReviewImpl(verdicts, lines, files);
	}

	verdicts(): readonly Verdict[] {
		return this.allVerdicts;
	}

	outcome<Result>(cases: ReviewOutcome<Result>): Result {
		if (this.lines.length + this.files.length === 0) {
			return cases.approve();
		}
		return cases.requestChanges();
	}

	lineViolations(): readonly LineViolation[] {
		return this.lines;
	}

	fileViolations(): readonly FileViolation[] {
		return this.files;
	}
}

export type { FileViolation, LineViolation, Review };
export { ReviewImpl };
