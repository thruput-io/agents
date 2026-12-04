import { Effect } from "effect";
import document from "../../../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import type { NotValid, Rules } from "../../domain/index.ts";
import { usageIn } from "./answer.ts";
import { bundledRuleDocuments, rulebookOf } from "./rule-files.ts";
import { rulesOver } from "./rules.ts";

const loadRules = (): Effect.Effect<Rules, NotValid> =>
	rulebookOf(bundledRuleDocuments, usageIn(document)).pipe(
		Effect.map(rulesOver),
	);

export { loadRules };
