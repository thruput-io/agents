import type { Verdict } from "../../domain/index.ts";
import type {
	CreateReviewBody,
	ReviewComment,
} from "../../generated/adapters/github/github.g.ts";

const RULES_URL = "https://thruput.se/agents/";
const COMMIT_ID_KEY = "commit_id";

interface ClassifiedFindings {
	readonly inline: ReviewComment[];
	readonly fileLevel: string[];
}

const findingText = (ruleId: string, description: string): string =>
	`${description} breaks **${ruleId}** ([rules](${RULES_URL})).`;

const classifyViolations = (
	verdicts: readonly Verdict[],
): ClassifiedFindings => {
	const inline: ReviewComment[] = [];
	const fileLevel: string[] = [];

	for (const verdict of verdicts) {
		if (verdict.type === "violation") {
			const message = findingText(verdict.ruleId, verdict.description);

			if ("line" in verdict.anchor && typeof verdict.anchor.line === "number") {
				inline.push({
					path: verdict.anchor.file,
					line: verdict.anchor.line,
					side: "RIGHT",
					body: message,
				});
			} else {
				fileLevel.push(`- \`${verdict.anchor.file}\`: ${message}`);
			}
		}
	}

	return { inline, fileLevel };
};

const summaryBody = (
	headSha: string,
	totalRules: number,
	findings: ClassifiedFindings,
): string => {
	const totalViolations = findings.inline.length + findings.fileLevel.length;

	if (totalViolations === 0) {
		return `**Verdict: approve**\n\n${totalRules} rules checked at ${headSha} against [the rules](${RULES_URL}): 0 violations.`;
	}

	const header = `**Verdict: request-changes**\n\n${totalRules} rules checked at ${headSha} against [the rules](${RULES_URL}): ${totalViolations} violations.`;

	if (findings.fileLevel.length === 0) {
		return header;
	}

	return `${header}\n\n${findings.fileLevel.join("\n")}`;
};

const encodeSubmission = (
	headSha: string,
	verdicts: readonly Verdict[],
): CreateReviewBody => {
	const findings = classifyViolations(verdicts);
	const hasViolations = findings.inline.length + findings.fileLevel.length > 0;

	if (hasViolations) {
		return {
			[COMMIT_ID_KEY]: headSha,
			event: "REQUEST_CHANGES",
			body: summaryBody(headSha, verdicts.length, findings),
			comments: findings.inline,
		};
	}

	return {
		[COMMIT_ID_KEY]: headSha,
		event: "APPROVE",
		body: summaryBody(headSha, verdicts.length, findings),
		comments: findings.inline,
	};
};

export { encodeSubmission };
