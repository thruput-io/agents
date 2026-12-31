import { Effect } from "effect";
// ruleid: no-generated-structs-inward
import { ProbeTier } from "../../tools/pr-review/src/generated/domain/domain.g.ts";
// ruleid: no-generated-structs-inward
import type { Rule } from "../../tools/pr-review/src/generated/domain/domain.g.ts";
// ok: no-generated-structs-inward
import type { Page } from "../../tools/pr-review/src/domain/page.ts";
// ok: no-generated-structs-inward
// ruleid: no-generated-adapter-client-outside-host-adapters
import { pullsGet } from "../../tools/pr-review/src/generated/adapters/github/client.g.ts";

// ruleid: no-generated-structs-inward
export type { Group } from "../../tools/pr-review/src/generated/domain/domain.g.ts";

const keepReferences = (page: Page, rule: Rule): Effect.Effect<Page> => {
	void ProbeTier;
	void pullsGet;
	void rule;
	return Effect.succeed(page);
};

export { keepReferences };
