import slugify from "@sindresorhus/slugify";
import Mustache from "mustache";
import templates from "../../../templates/review.json" with { type: "json" };
import type { FileViolation, Review } from "../../domain/review.ts";
import type { RuleId } from "../../domain/rule-id.ts";
import type { Description } from "../../domain/verdict.ts";

class ReviewTemplates {
	private constructor() {
		Object.freeze(this);
	}

	static finding(ruleId: RuleId, description: Description): string {
		const label = ruleId.format((raw) => raw);
		return Mustache.render(templates.finding, {
			label,
			slug: slugify(label.replaceAll("'", "")),
			description: description.format((raw) => raw),
		});
	}

	static fileFinding([ruleId, anchor, description]: FileViolation): string {
		const label = ruleId.format((raw) => raw);
		return anchor.format(({ file }) =>
			Mustache.render(templates.fileFinding, {
				file,
				label,
				slug: slugify(label.replaceAll("'", "")),
				description: description.format((raw) => raw),
			}),
		);
	}

	private static summaryContext(
		sha: string,
		review: Review,
	): {
		readonly total: number;
		readonly sha: string;
		readonly violations: number;
		readonly files: string;
	} {
		return {
			total: review.verdicts().length,
			sha,
			violations:
				review.lineViolations().length + review.fileViolations().length,
			files: review
				.fileViolations()
				.map(ReviewTemplates.fileFinding)
				.join("\n"),
		};
	}

	static githubSummary(sha: string, review: Review): string {
		const ctx = ReviewTemplates.summaryContext(sha, review);
		return review.outcome({
			approve: () => Mustache.render(templates.githubApprove, ctx),
			requestChanges: () =>
				Mustache.render(templates.githubRequestChanges, ctx),
		});
	}

	static azureSummary(
		sha: string,
		review: Review,
		[displayName, url]: readonly [string, string],
	): string {
		const ctx = {
			...ReviewTemplates.summaryContext(sha, review),
			displayName,
			url,
		};
		return review.outcome({
			approve: () => Mustache.render(templates.azureApprove, ctx),
			requestChanges: () => Mustache.render(templates.azureRequestChanges, ctx),
		});
	}

	static azureLedger(sha: string, review: Review): readonly [string, string] {
		const rows = review.verdicts().map((verdict) =>
			verdict.format((data) => {
				if (!("anchor" in data)) {
					return { ruleId: data.ruleId, type: data.type };
				}
				let location = data.anchor.file;
				if (data.anchor.line !== undefined) {
					location = Mustache.render(templates.lineLocation, data.anchor);
				}
				return {
					ruleId: data.ruleId,
					type: data.type,
					location,
					description: data.description,
				};
			}),
		);
		return [
			Mustache.render(templates.azureLedgerName, { sha }),
			Mustache.render(templates.azureLedgerBody, { sha, rows }),
		];
	}

	static adoPath(path: string): string {
		if (path.startsWith("/")) {
			return path;
		}
		return Mustache.render(templates.adoPath, { path });
	}
}

export { ReviewTemplates };
