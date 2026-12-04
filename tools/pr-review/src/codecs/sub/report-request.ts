import { Effect } from "effect";
import type { z } from "zod";
import { Anchor } from "../../domain/anchor.ts";
import { Clean } from "../../domain/clean.ts";
import { Description } from "../../domain/description.ts";
import { NotApplicable } from "../../domain/not-applicable.ts";
import type { NotValid } from "../../domain/not-valid.ts";
import { Probe } from "../../domain/probe.ts";
import type { Verdict } from "../../domain/verdict.ts";
import { Violation } from "../../domain/violation.ts";
import { ReportBody } from "../../generated/client/review-tool-probe.g.ts";

const verdictFromReport = (raw: z.output<typeof ReportBody>): Verdict => {
	if ("anchor" in raw) {
		return Violation.of(
			raw.rule,
			Anchor.of(raw.anchor),
			Description.of(raw.description),
		);
	}

	if (raw.verdict === ReportBody.options[1].shape.verdict.value) {
		return Clean.of(raw.rule);
	}

	return NotApplicable.of(raw.rule);
};

const decodeReportRequest = (
	raw: z.input<typeof ReportBody>,
): Effect.Effect<
	{ readonly probe: Probe; readonly verdict: Verdict },
	NotValid
> => {
	const parsed = ReportBody.decode(raw);

	return Effect.succeed({
		probe: Probe.of(parsed.probe),
		verdict: verdictFromReport(parsed),
	});
};

export { decodeReportRequest };
