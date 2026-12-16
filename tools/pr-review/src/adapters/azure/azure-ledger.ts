import type { Verdict } from "../../domain/index.ts";

const RULES_URL = "https://thruput.se/agents/";

const isLineViolation = (verdict: Verdict): boolean =>
	verdict.type === "violation" &&
	"line" in verdict.anchor &&
	typeof verdict.anchor.line === "number";

const ledgerRow = (verdict: Verdict): string => {
	if (verdict.type !== "violation") {
		return `${verdict.ruleId}\t${verdict.type}`;
	}
	if ("line" in verdict.anchor && typeof verdict.anchor.line === "number") {
		return `${verdict.ruleId}\tviolation\t${verdict.anchor.file}:${verdict.anchor.line}\t${verdict.description}`;
	}
	return `${verdict.ruleId}\tviolation\t${verdict.anchor.file}\t${verdict.description}`;
};

const formatAzureLedger = (
	headSha: string,
	verdicts: readonly Verdict[],
): readonly [string, string] => [
	`review-ledger-${headSha}.txt`,
	[
		`Review Ledger (${headSha})`,
		"rule\tverdict\tanchor\tdescription",
		...verdicts.map(ledgerRow),
	].join("\n"),
];

const fileLines = (verdicts: readonly Verdict[]): readonly string[] => {
	const lines: string[] = [];
	for (const verdict of verdicts) {
		if (verdict.type === "violation" && !isLineViolation(verdict)) {
			lines.push(
				`- \`${verdict.anchor.file}\`: **${verdict.ruleId}** ([rules](${RULES_URL}))\n\n${verdict.description}`,
			);
		}
	}
	return lines;
};

const formatAzureSummary = (
	headSha: string,
	verdicts: readonly Verdict[],
	[displayName, url]: readonly [string, string],
): string => {
	const violations = verdicts.filter((v) => v.type === "violation").length;
	const link = `Ledger: [${displayName}](${url})`;
	if (violations === 0) {
		return `**Verdict: approve**\n\n${verdicts.length} rules checked at ${headSha} against [the rules](${RULES_URL}): 0 violations.\n\n${link}`;
	}
	const header = `**Verdict: request-changes**\n\n${verdicts.length} rules checked at ${headSha} against [the rules](${RULES_URL}): ${violations} violations.`;
	const files = fileLines(verdicts);
	if (files.length === 0) {
		return `${header}\n\n${link}`;
	}
	return `${header}\n\n${files.join("\n")}\n\n${link}`;
};

export { formatAzureLedger, formatAzureSummary };
