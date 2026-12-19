import {
	Clean as CleanSchema,
	type FileAnchor,
	type LineAnchor,
	NotApplicable as NotApplicableSchema,
	type VerdictEnum,
	Violation as ViolationSchema,
} from "../generated/domain/domain.g.ts";
import type { RuleId } from "./rule-id.ts";
import type {
	ValidAnchor,
	ValidFileAnchor,
	ValidLineAnchor,
} from "./surface.ts";

interface Description {
	readonly format: <Result>(render: (text: string) => Result) => Result;
}

const Description = {
	of(text: string): Description {
		return Object.freeze({
			format: <Result>(render: (raw: string) => Result): Result => render(text),
		});
	},
};

interface VerdictMatch<Result> {
	readonly clean: (ruleId: RuleId) => Result;
	readonly notApplicable: (ruleId: RuleId) => Result;
	readonly violation: (
		ruleId: RuleId,
		anchor: ValidAnchor,
		description: Description,
	) => Result;
}

interface Verdict {
	readonly isFor: (ruleId: RuleId) => boolean;
	readonly classify: <Result>(cases: VerdictMatch<Result>) => Result;
	readonly format: <Result>(render: (data: VerdictEnum) => Result) => Result;
}

interface Violation extends Verdict {}
interface Clean extends Verdict {}
interface NotApplicable extends Verdict {}

const serializeAnchor = (anchor: ValidAnchor): FileAnchor | LineAnchor =>
	anchor.classify<FileAnchor | LineAnchor>({
		file: (fileAnchor: ValidFileAnchor): FileAnchor =>
			fileAnchor.format((data) => data),
		line: (lineAnchor: ValidLineAnchor): LineAnchor =>
			lineAnchor.format((data) => data),
	});

class ViolationImpl implements Violation {
	private readonly ruleId: RuleId;
	private readonly anchor: ValidAnchor;
	private readonly description: Description;

	constructor(ruleId: RuleId, anchor: ValidAnchor, description: Description) {
		this.ruleId = ruleId;
		this.anchor = anchor;
		this.description = description;
		Object.freeze(this);
	}

	isFor(other: RuleId): boolean {
		return this.ruleId.sameAs(other);
	}

	classify<Result>(cases: VerdictMatch<Result>): Result {
		return cases.violation(this.ruleId, this.anchor, this.description);
	}

	format<Result>(render: (data: VerdictEnum) => Result): Result {
		return render({
			ruleId: this.ruleId.format((id) => id),
			type: ViolationSchema.shape.type.value,
			anchor: serializeAnchor(this.anchor),
			description: this.description.format((text) => text),
		});
	}
}

const Violation = {
	of(ruleId: RuleId, anchor: ValidAnchor, description: Description): Violation {
		return new ViolationImpl(ruleId, anchor, description);
	},
};

const Clean = {
	of(ruleId: RuleId): Clean {
		return Object.freeze({
			isFor: (other: RuleId): boolean => ruleId.sameAs(other),
			classify: <Result>(cases: VerdictMatch<Result>): Result =>
				cases.clean(ruleId),
			format: <Result>(render: (data: VerdictEnum) => Result): Result =>
				render({
					ruleId: ruleId.format((id) => id),
					type: CleanSchema.shape.type.value,
				}),
		});
	},
};

const NotApplicable = {
	of(ruleId: RuleId): NotApplicable {
		return Object.freeze({
			isFor: (other: RuleId): boolean => ruleId.sameAs(other),
			classify: <Result>(cases: VerdictMatch<Result>): Result =>
				cases.notApplicable(ruleId),
			format: <Result>(render: (data: VerdictEnum) => Result): Result =>
				render({
					ruleId: ruleId.format((id) => id),
					type: NotApplicableSchema.shape.type.value,
				}),
		});
	},
};

export type { Verdict };
export { Clean, Description, NotApplicable, Violation };
