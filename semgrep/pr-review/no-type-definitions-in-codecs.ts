import type { Rule } from "../tools/pr-review/src/domain/rule.ts";

// ruleid: no-type-definitions-in-codecs
type LocalAlias = Rule;

// ruleid: no-type-definitions-in-codecs
interface LocalShape {
	readonly rule: Rule;
}

// ok: no-type-definitions-in-codecs
const passThrough = (rule: Rule): Rule => rule;

export type { LocalAlias, LocalShape };
export { passThrough };
