// ruleid: no-generated-codecs
import type { StoredPlace } from "../../tools/pr-review/src/generated/codecs/stored-place.g.ts";
// ruleid: no-generated-codecs
import "../tools/pr-review/src/generated/codecs/side-effect.g.ts";
// ruleid: no-generated-codecs
export * from "../../tools/pr-review/src/generated/codecs/reexport.g.ts";

// ruleid: no-generated-codecs
const dynamicCodec = () => import("../tools/pr-review/src/generated/codecs/dynamic.g.ts");

// ok: no-generated-codecs
import type { Rule } from "../../tools/pr-review/src/domain/rule.ts";

export { dynamicCodec };
export type { Rule, StoredPlace };
