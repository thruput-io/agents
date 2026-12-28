import slugify from "@sindresorhus/slugify";
import Mustache from "mustache";
import templates from "../../../templates/review.json" with { type: "json" };
import type {
	Description,
	Review,
	RuleId,
	ValidAnchor,
	VerdictTarget,
} from "../../domain/index.ts";

interface LineTarget {
	readonly file: string;
	readonly line: number;
}

type LineHandler = (
	anchor: LineTarget,
	ruleId: string,
	description: string,
) => void;
type FileHandler = (file: string, ruleId: string, description: string) => void;
type RowHandler = (row: object) => void;
type Handlers = readonly [LineHandler, FileHandler, RowHandler];

type AnchorCases = Parameters<ValidAnchor["classify"]>[0];
type FileAnchorTarget = Parameters<AnchorCases["file"]>[0];
type LineAnchorTarget = Parameters<AnchorCases["line"]>[0];

const recordViolation = (
	[onLine, onFile, onRow]: Handlers,
	[id, desc, anchor]: readonly [string, string, ValidAnchor],
): void => {
	anchor.classify<void>({
		file: (fa: FileAnchorTarget): void => {
			fa.format((a: { readonly file: string }): void => {
				onFile(a.file, id, desc);
				onRow({
					ruleId: id,
					type: "violation",
					location: a.file,
					description: desc,
				});
			});
		},
		line: (la: LineAnchorTarget): void => {
			la.format((d: LineTarget): void => {
				onLine(d, id, desc);
				onRow({
					ruleId: id,
					type: "violation",
					location: Mustache.render(templates.lineLocation, d),
					description: desc,
				});
			});
		},
	});
};

const scanVerdicts = (
	review: Review,
	handlers: Handlers,
): readonly [number, number] => {
	let violations = 0;
	const target: VerdictTarget = {
		clean: (ruleId: RuleId): void => {
			handlers[2](
				ruleId.format((id: string): object => ({ ruleId: id, type: "clean" })),
			);
		},
		notApplicable: (ruleId: RuleId): void => {
			handlers[2](
				ruleId.format((id: string): object => ({
					ruleId: id,
					type: "notApplicable",
				})),
			);
		},
		violation: (
			ruleId: RuleId,
			anchor: ValidAnchor,
			description: Description,
		): void => {
			violations += 1;
			ruleId.format((id: string): void => {
				description.format((desc: string): void => {
					recordViolation(handlers, [id, desc, anchor]);
				});
			});
		},
	};
	const all = review.verdicts();
	for (const verdict of all) {
		verdict.deliverTo(target);
	}
	return [all.length, violations] as const;
};

class ReviewTemplates {
	private constructor() {
		Object.freeze(this);
	}

	static finding(label: string, description: string): string {
		return Mustache.render(templates.finding, {
			label,
			slug: slugify(label.replaceAll("'", "")),
			description,
		});
	}

	static fileFinding(file: string, label: string, description: string): string {
		return Mustache.render(templates.fileFinding, {
			file,
			label,
			slug: slugify(label.replaceAll("'", "")),
			description,
		});
	}

	static scan(
		review: Review,
		handlers: readonly [LineHandler, FileHandler, RowHandler],
	): readonly [number, number] {
		return scanVerdicts(review, handlers);
	}

	static githubSummary(
		sha: string,
		[total, violations]: readonly [number, number],
		fileFindings: readonly string[],
	): string {
		const ctx = {
			total,
			sha,
			violations,
			files: fileFindings.join("\n"),
		};
		if (violations === 0) {
			return Mustache.render(templates.githubApprove, ctx);
		}
		return Mustache.render(templates.githubRequestChanges, ctx);
	}

	static azureLedger(
		sha: string,
		rows: readonly object[],
	): readonly [string, string] {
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

export type { LineTarget };
export { ReviewTemplates };
