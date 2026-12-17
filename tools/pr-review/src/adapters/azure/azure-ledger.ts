import type { Verdict } from "../../domain/index.ts";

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

export { formatAzureLedger };
