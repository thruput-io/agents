import type { Verdict } from "../generated/domain/domain.g.ts";
import type { CommitSha } from "./commit-sha.ts";
import { InlineFinding } from "./inline-finding.ts";
import { LedgerDocument } from "./ledger-document.ts";

const RULES_URL = "https://thruput.se/agents/";

interface OutcomeCases<Result> {
	approve: () => Result;
	requestChanges: () => Result;
}

const findingText = (ruleId: string, description: string): string =>
	`**${ruleId}** ([rules](${RULES_URL}))\n\n${description}`;

const ledgerLine = (verdict: Verdict): string => {
	if (verdict.type !== "violation") {
		return `${verdict.ruleId}\t${verdict.type}`;
	}
	if ("line" in verdict.anchor && typeof verdict.anchor.line === "number") {
		return `${verdict.ruleId}\tviolation\t${verdict.anchor.file}:${verdict.anchor.line}\t${verdict.description}`;
	}
	return `${verdict.ruleId}\tviolation\t${verdict.anchor.file}\t${verdict.description}`;
};

const classify = (
	verdicts: readonly Verdict[],
): readonly [readonly InlineFinding[], readonly string[]] => {
	const inline: InlineFinding[] = [];
	const fileLevel: string[] = [];
	for (const verdict of verdicts) {
		if (verdict.type === "violation") {
			const body = findingText(verdict.ruleId, verdict.description);
			if ("line" in verdict.anchor && typeof verdict.anchor.line === "number") {
				inline.push(
					InlineFinding.of(verdict.anchor.file, verdict.anchor.line, body),
				);
			} else {
				fileLevel.push(`- \`${verdict.anchor.file}\`: ${body}`);
			}
		}
	}
	return [Object.freeze(inline), Object.freeze(fileLevel)];
};

class ReviewReport {
	private readonly headSha: CommitSha;
	private readonly verdicts: readonly Verdict[];
	private readonly inline: readonly InlineFinding[];
	private readonly fileLevel: readonly string[];

	private constructor(
		headSha: CommitSha,
		verdicts: readonly Verdict[],
		[inline, fileLevel]: readonly [readonly InlineFinding[], readonly string[]],
	) {
		this.headSha = headSha;
		this.verdicts = Object.freeze([...verdicts]);
		this.inline = inline;
		this.fileLevel = fileLevel;
		Object.freeze(this);
	}

	static of(headSha: CommitSha, verdicts: readonly Verdict[]): ReviewReport {
		return new ReviewReport(headSha, verdicts, classify(verdicts));
	}

	outcome<Result>(cases: OutcomeCases<Result>): Result {
		if (this.inline.length + this.fileLevel.length === 0) {
			return cases.approve();
		}
		return cases.requestChanges();
	}

	mapFindings<Result>(into: (finding: InlineFinding) => Result): Result[] {
		return this.inline.map(into);
	}

	foldSummary<Result>(into: (text: string) => Result): Result {
		const totalViolations = this.inline.length + this.fileLevel.length;
		return this.headSha.fold((sha) => {
			if (totalViolations === 0) {
				return into(
					`**Verdict: approve**\n\n${this.verdicts.length} rules checked at ${sha} against [the rules](${RULES_URL}): 0 violations.`,
				);
			}
			const header = `**Verdict: request-changes**\n\n${this.verdicts.length} rules checked at ${sha} against [the rules](${RULES_URL}): ${totalViolations} violations.`;
			if (this.fileLevel.length === 0) {
				return into(header);
			}
			return into(`${header}\n\n${this.fileLevel.join("\n")}`);
		});
	}

	ledger(): LedgerDocument {
		return this.headSha.fold((sha) =>
			LedgerDocument.of(
				`review-ledger-${sha}.txt`,
				[
					`Review Ledger (${sha})`,
					"rule\tverdict\tanchor\tdescription",
					...this.verdicts.map(ledgerLine),
				].join("\n"),
			),
		);
	}
}

export { ReviewReport };
