import slugify from "@sindresorhus/slugify";
import type { RuleId as GeneratedRuleId } from "../generated/domain/domain.g.ts";

const APOSTROPHE_CODE = 39;

class RuleId {
	private readonly raw: GeneratedRuleId;

	private constructor(raw: GeneratedRuleId) {
		this.raw = raw;
		Object.freeze(this);
	}

	static of(raw: GeneratedRuleId): RuleId {
		return new RuleId(raw);
	}

	sameAs(other: RuleId): boolean {
		return this.raw === other.raw;
	}

	format<Result>(render: (label: string, slug: string) => Result): Result {
		return render(
			this.raw,
			slugify(
				this.raw.replaceAll(
					String.fromCharCode(APOSTROPHE_CODE),
					String.fromCharCode(),
				),
			),
		);
	}
}

export { RuleId };
