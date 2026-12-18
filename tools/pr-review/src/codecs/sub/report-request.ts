import { Effect } from "effect";
import type { z } from "zod";
import { Anchor } from "../../domain/anchor.ts";
import { NotValid } from "../../domain/errors.ts";
import { VerdictState } from "../../domain/verdict.ts";
import { ReportBody } from "../../generated/client/review-tool-probe.g.ts";
import {
	Clean,
	type LedgerAnchor,
	NotApplicable,
	Violation,
} from "../../generated/domain/domain.g.ts";

const LINE_ANCHOR = /^(?<file>.*):(?<line>[1-9]\d*)$/u;

const anchorFrom = (raw: string): readonly [LedgerAnchor, Anchor] => {
	const match = LINE_ANCHOR.exec(raw);
	if (match?.groups !== undefined) {
		const { file, line } = match.groups;
		if (file !== undefined && line !== undefined) {
			const data = { file, line: Number(line) };
			return [data, Anchor.line(data)];
		}
	}
	const data = { file: raw };
	return [data, Anchor.file(data)];
};

const isViolationReport = (
	raw: z.output<typeof ReportBody>,
): raw is z.output<(typeof ReportBody.options)[0]> =>
	Object.hasOwn(raw, ReportBody.options[0].keyof().enum.anchor);

const isCleanReport = (
	raw:
		| z.output<(typeof ReportBody.options)[1]>
		| z.output<(typeof ReportBody.options)[2]>,
): raw is z.output<(typeof ReportBody.options)[1]> =>
	raw.verdict === ReportBody.options[1].shape.verdict.value;

const verdictFromReport = (raw: z.output<typeof ReportBody>): VerdictState => {
	if (isViolationReport(raw)) {
		const [anchorData, anchor] = anchorFrom(raw.anchor);
		return VerdictState.violation(
			Violation.decode({
				ruleId: raw.rule,
				type: Violation.shape.type.value,
				description: raw.description,
				anchor: anchorData,
			}),
			anchor,
		);
	}

	if (isCleanReport(raw)) {
		return VerdictState.clean(
			Clean.decode({
				ruleId: raw.rule,
				type: Clean.shape.type.value,
			}),
		);
	}

	return VerdictState.notApplicable(
		NotApplicable.decode({
			ruleId: raw.rule,
			type: NotApplicable.shape.type.value,
		}),
	);
};

const decode = (
	raw: Effect.Effect<z.input<typeof ReportBody>, Error>,
): Effect.Effect<VerdictState, NotValid> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.map(
			(input: z.input<typeof ReportBody>): VerdictState =>
				verdictFromReport(ReportBody.decode(input)),
		),
	);

export { decode };
