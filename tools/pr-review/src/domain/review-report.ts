import type { Verdict } from "../generated/domain/domain.g.ts";

const RULES_URL = "https://thruput.se/agents/";

interface InlineFinding {
	readonly file: string;
	readonly line: number;
	readonly body: string;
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
				inline.push({
					file: verdict.anchor.file,
					line: verdict.anchor.line,
					body,
				});
			} else {
				fileLevel.push(`- \`${verdict.anchor.file}\`: ${body}`);
			}
		}
	}
	return [Object.freeze(inline), Object.freeze(fileLevel)];
};

class ReviewReport {
	private readonly headSha: string;
	private readonly verdicts: readonly Verdict[];
	private readonly inline: readonly InlineFinding[];
	private readonly fileLevel: readonly string[];

	private constructor(
		headSha: string,
		verdicts: readonly Verdict[],
		[inline, fileLevel]: readonly [readonly InlineFinding[], readonly string[]],
	) {
		this.headSha = headSha;
		this.verdicts = Object.freeze([...verdicts]);
		this.inline = inline;
		this.fileLevel = fileLevel;
		Object.freeze(this);
	}

	static of(headSha: string, verdicts: readonly Verdict[]): ReviewReport {
		return new ReviewReport(headSha, verdicts, classify(verdicts));
	}

	approved(): boolean {
		return this.inline.length + this.fileLevel.length === 0;
	}

	inlineFindings(): readonly InlineFinding[] {
		return this.inline;
	}

	summary(): string {
		const totalViolations = this.inline.length + this.fileLevel.length;
		if (totalViolations === 0) {
			return `**Verdict: approve**\n\n${this.verdicts.length} rules checked at ${this.headSha} against [the rules](${RULES_URL}): 0 violations.`;
		}
		const header = `**Verdict: request-changes**\n\n${this.verdicts.length} rules checked at ${this.headSha} against [the rules](${RULES_URL}): ${totalViolations} violations.`;
		if (this.fileLevel.length === 0) {
			return header;
		}
		return `${header}\n\n${this.fileLevel.join("\n")}`;
	}

	ledger(): readonly [string, string] {
		const content = [
			`Review Ledger (${this.headSha})`,
			"rule\tverdict\tanchor\tdescription",
			...this.verdicts.map(ledgerLine),
		].join("\n");
		return [`review-ledger-${this.headSha}.txt`, content];
	}
}

export type { InlineFinding };
export { ReviewReport };
