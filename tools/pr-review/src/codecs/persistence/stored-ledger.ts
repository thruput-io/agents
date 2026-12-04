import { Ajv2020 } from "ajv/dist/2020.js";
import { Effect } from "effect";
import storedReviewSchema from "../../../schemas/stored-review.schema.json" with {
	type: "json",
};
import { type Anchor, anchorCodec } from "../../domain/anchor.ts";
import { Clean } from "../../domain/clean.ts";
import {
	type Description,
	descriptionCodec,
} from "../../domain/description.ts";
import { NotApplicable } from "../../domain/not-applicable.ts";
import { NotValid } from "../../domain/not-valid.ts";
import type { Verdict } from "../../domain/verdict.ts";
import { Violation } from "../../domain/violation.ts";
import type { Id } from "../../generated/domain/rules.g.ts";
import type { LedgerEntry } from "../../generated/persistence/stored-review.g.ts";

const ajv = new Ajv2020({ strict: false });
const checkLedgerEntry = ajv.compile<LedgerEntry>({
	...storedReviewSchema.$defs.LedgerEntry,
	$defs: storedReviewSchema.$defs,
});

const invalid = (): NotValid => NotValid.create();

const verdictFromEntry = (entry: LedgerEntry): Verdict => {
	if ("anchor" in entry) {
		return Violation.of(
			entry.rule,
			anchorCodec.decode(entry.anchor),
			descriptionCodec.decode(entry.description),
		);
	}

	if (entry.verdict === "clean") {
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
	verdict
		.fold<Effect.Effect<LedgerEntry, NotValid>>({
			violation: (
				rule: Id,
				anchor: Anchor,
				description: Description,
			): Effect.Effect<LedgerEntry, NotValid> =>
				Effect.all({
					rule: Effect.succeed(rule),
					anchor: anchorCodec.encode(anchor),
					description: descriptionCodec.encode(description),
				}),
			clean: (rule: Id): Effect.Effect<LedgerEntry, NotValid> =>
				Effect.succeed({ rule, verdict: "clean" }),
			notApplicable: (rule: Id): Effect.Effect<LedgerEntry, NotValid> =>
				Effect.succeed({ rule, verdict: "N/A" }),
		})
		.pipe(Effect.filterOrFail(checkLedgerEntry, invalid));

export { decodeLedgerEntry, encodeLedgerEntry };
