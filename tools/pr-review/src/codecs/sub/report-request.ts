import { Effect } from "effect";
import type { z } from "zod";
import { anchorCodec } from "../../domain/anchor.ts";
import { Clean } from "../../domain/clean.ts";
import { descriptionCodec } from "../../domain/description.ts";
import { NotApplicable } from "../../domain/not-applicable.ts";
import type { NotValid } from "../../domain/not-valid.ts";
import { type Probe, probeCodec } from "../../domain/probe.ts";
import type { Verdict } from "../../domain/verdict.ts";
import { Violation } from "../../domain/violation.ts";
import { ReportBody } from "../../generated/client/review-tool-probe.g.ts";

const verdictFromReport = (raw: z.output<typeof ReportBody>): Verdict => {
	if ("anchor" in raw) {
		return Violation.of(
			raw.rule,
			anchorCodec.decode(raw.anchor),
			descriptionCodec.decode(raw.description),
		);
	}

	if (raw.verdict === "clean") {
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
		probe: probeCodec.decode(parsed.probe),
		verdict: verdictFromReport(parsed),
	});
};

export { decodeReportRequest };
