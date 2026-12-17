import { Effect } from "effect";
import type { z } from "zod";
import { NotValid } from "../../domain/errors.ts";
import { ReportBody } from "../../generated/client/review-tool-probe.g.ts";
import {
	Clean,
	type LedgerAnchor,
	NotApplicable,
	type ProbeId,
	type Verdict,
	Violation,
} from "../../generated/domain/domain.g.ts";
import { decode as decodeProbe } from "./instructions-request.ts";

const LINE_ANCHOR = /^(?<file>.*):(?<line>[1-9]\d*)$/u;

const anchorFrom = (raw: string): LedgerAnchor => {
	const match = LINE_ANCHOR.exec(raw);
	if (match?.groups !== undefined) {
		const { file, line } = match.groups;
		if (file !== undefined && line !== undefined) {
			return { file, line: Number(line) };
		}
	}
	return { file: raw };
};

const verdictFromReport = (raw: z.output<typeof ReportBody>): Verdict => {
	if ("anchor" in raw) {
		return Violation.decode({
			ruleId: raw.rule,
			type: Violation.shape.type.value,
			description: raw.description,
			anchor: anchorFrom(raw.anchor),
		});
	}

	if (raw.verdict === ReportBody.options[1].shape.verdict.value) {
		return Clean.decode({
			ruleId: raw.rule,
			type: Clean.shape.type.value,
		});
	}

	return NotApplicable.decode({
		ruleId: raw.rule,
		type: NotApplicable.shape.type.value,
	});
};

const decode = (
	raw: Effect.Effect<z.input<typeof ReportBody>, Error>,
): Effect.Effect<readonly [readonly [ProbeId, string], Verdict], NotValid> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.flatMap((input: z.input<typeof ReportBody>) => {
			const parsed = ReportBody.decode(input);

			return decodeProbe(Effect.succeed({ probe: parsed.probe })).pipe(
				Effect.map(
					(
						probe: readonly [ProbeId, string],
					): readonly [readonly [ProbeId, string], Verdict] => [
						probe,
						verdictFromReport(parsed),
					],
				),
			);
		}),
	);

export { decode };
