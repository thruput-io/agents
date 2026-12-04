import { Ajv2020 } from "ajv/dist/2020.js";
import { Effect } from "effect";
import storedReviewSchema from "../../../schemas/stored-review.schema.json" with {
	type: "json",
};
import { Anchor } from "../../domain/anchor.ts";
import { Clean } from "../../domain/clean.ts";
import { Description } from "../../domain/description.ts";
import { NotApplicable } from "../../domain/not-applicable.ts";
import { NotValid } from "../../domain/not-valid.ts";
import type { Verdict } from "../../domain/verdict.ts";
import { Violation } from "../../domain/violation.ts";
import type { Id } from "../../generated/domain/rules.g.ts";
import type { LedgerEntry } from "../../generated/persistence/stored-review.g.ts";

const ajv = new Ajv2020();
const checkLedgerEntry = ajv.compile<LedgerEntry>({
	...storedReviewSchema.$defs.LedgerEntry,
	$defs: storedReviewSchema.$defs,
});

const invalid = (): NotValid => NotValid.create();

const cleanConst: string | undefined =
	storedReviewSchema.$defs.LedgerEntry.oneOf[1]?.properties.verdict?.const;
const notApplicableConst: string | undefined =
	storedReviewSchema.$defs.LedgerEntry.oneOf[2]?.properties.verdict?.const;

const verdictFromEntry = (entry: LedgerEntry): Verdict => {
	if ("anchor" in entry) {
		return Violation.of(
			entry.rule,
			Anchor.of(entry.anchor),
			Description.of(entry.description),
		);
	}

	if (entry.verdict === cleanConst) {
		return Clean.of(entry.rule);
	}

	return NotApplicable.of(entry.rule);
};

const decodeLedgerEntry = (
	raw: LedgerEntry,
): Effect.Effect<Verdict, NotValid> =>
	Effect.succeed(raw).pipe(
		Effect.filterOrFail(checkLedgerEntry, invalid),
		Effect.map(verdictFromEntry),
	);

const encodeLedgerEntry = (
	verdict: Verdict,
): Effect.Effect<LedgerEntry, NotValid> =>
	Effect.succeed(
		verdict.fold<object>({
			violation: (
				rule: Id,
				anchor: Anchor,
				description: Description,
			): LedgerEntry => ({
				rule,
				anchor: anchor.location,
				description: description.text,
			}),
			clean: (rule: Id): object => ({ rule, verdict: cleanConst }),
			notApplicable: (rule: Id): object => ({
				rule,
				verdict: notApplicableConst,
			}),
		}),
	).pipe(Effect.filterOrFail(checkLedgerEntry, invalid));

export { decodeLedgerEntry, encodeLedgerEntry };
