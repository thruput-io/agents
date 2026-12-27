import { Effect } from "effect";
import type { z } from "zod";
import { Anchor } from "../../domain/anchor.ts";
import { NotValid } from "../../domain/errors.ts";
import type { Ledger, ReportRequest } from "../../domain/ledger.ts";
import { RuleId } from "../../domain/rule-id.ts";
import type { Surface, ValidAnchor } from "../../domain/surface.ts";
import {
	Clean,
	Description,
	NotApplicable,
	Violation,
} from "../../domain/verdict.ts";
import { ReportBody } from "../../generated/client/review-tool-probe.g.ts";
import type { LedgerAnchor } from "../../generated/domain/domain.g.ts";

const anchorFrom = (raw: LedgerAnchor): Anchor => {
	if (raw.line !== undefined) {
		return Anchor.line({ file: raw.file, line: raw.line });
	}
	return Anchor.file({ file: raw.file });
};

const isViolationReport = (
	raw: z.output<typeof ReportBody>,
): raw is z.output<(typeof ReportBody.options)[0]> =>
	raw.verdict === ReportBody.options[0].shape.verdict.value;

const isCleanReport = (
	raw:
		| z.output<(typeof ReportBody.options)[1]>
		| z.output<(typeof ReportBody.options)[2]>,
): raw is z.output<(typeof ReportBody.options)[1]> =>
	raw.verdict === ReportBody.options[1].shape.verdict.value;

const requestFromReport = (raw: z.output<typeof ReportBody>): ReportRequest => {
	const ruleId = RuleId.of(raw.rule);
	if (isViolationReport(raw)) {
		const candidate = anchorFrom(raw.anchor);
		const description = Description.of(raw.description);
		return (ledger: Ledger, surface: Surface) =>
			surface
				.anchor(candidate)
				.pipe(
					Effect.flatMap((validAnchor: ValidAnchor) =>
						ledger.report(Violation.of(ruleId, validAnchor, description)),
					),
				);
	}

	if (isCleanReport(raw)) {
		return (ledger: Ledger) => ledger.report(Clean.of(ruleId));
	}

	return (ledger: Ledger) => ledger.report(NotApplicable.of(ruleId));
};

const decode = (
	raw: Effect.Effect<z.input<typeof ReportBody>, Error>,
): Effect.Effect<ReportRequest, NotValid> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.map(
			(input: z.input<typeof ReportBody>): ReportRequest =>
				requestFromReport(ReportBody.decode(input)),
		),
	);

export { decode };
