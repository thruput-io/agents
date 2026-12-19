import type { Effect } from "effect";
import type { Anchor } from "./anchor.ts";
import type { NotValid } from "./errors.ts";

interface ValidAnchor {}
interface ValidFileAnchor extends ValidAnchor {}
interface ValidLineAnchor extends ValidAnchor {}

interface Surface {
	anchor(anchor: Anchor): Effect.Effect<ValidAnchor, NotValid>;
}

export type { Surface, ValidAnchor, ValidFileAnchor, ValidLineAnchor };
