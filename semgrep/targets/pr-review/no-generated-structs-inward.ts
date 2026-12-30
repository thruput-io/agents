import { Effect } from "effect";
// ruleid: no-generated-structs-inward
import { ProbeTier } from "../../tools/pr-review/src/generated/domain/domain.g.ts";
// ruleid: no-generated-structs-inward
import type { Rule } from "../../tools/pr-review/src/generated/domain/domain.g.ts";
// ok: no-generated-structs-inward
import type { Page } from "../../tools/pr-review/src/domain/page.ts";

// ruleid: no-generated-structs-inward
export type { Group } from "../../tools/pr-review/src/generated/domain/domain.g.ts";

const keepReferences = (page: Page, rule: Rule): Effect.Effect<Page> => {
	void ProbeTier;
	void rule;
	return Effect.succeed(page);
};

export { keepReferences };
