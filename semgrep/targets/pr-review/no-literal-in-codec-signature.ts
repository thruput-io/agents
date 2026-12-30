import { z } from "zod";
import { Forward } from "../../tools/pr-review/src/domain/forward.ts";
import { Rule } from "../../tools/pr-review/src/domain/rule.ts";
import { RuleId } from "../../tools/pr-review/src/generated/domain/rule-id.g.ts";

// ruleid: no-literal-in-codec-signature
const BadLiteralCodec = z.codec(z.literal("forward"), z.custom<Forward>(), {
	decode: (): Forward => Forward.create(),
	// ruleid: no-literal-in-codec-signature
	encode: (): "forward" => "forward",
});

// ruleid: no-literal-in-codec-signature
const BadEnumCodec = z.enum(["forward"]);

// ruleid: no-literal-in-codec-signature
const BadStringCodec = z.codec(z.string(), z.custom<Rule>(), {
	// ruleid: no-literal-in-codec-signature
	decode: (id: string): Rule => Rule.of({ id }),
	// ruleid: no-literal-in-codec-signature
	encode: (rule: Rule): string => Rule.shapeOf(rule).id,
});

// ruleid: no-literal-in-codec-signature
const badParam = (kind: "forward"): Forward => {
	void kind;
	return Forward.create();
};

// ok: no-literal-in-codec-signature
const GoodCodec = z.codec(RuleId, z.custom<Rule>(), {
	// ok: no-literal-in-codec-signature
	decode: (id: RuleId): Rule => Rule.of({ id }),
	// ok: no-literal-in-codec-signature
	encode: (rule: Rule): RuleId => Rule.shapeOf(rule).id,
});

// ok: no-literal-in-codec-signature
const matchCall = (when: (pattern: object, handler: () => Forward) => Forward): Forward =>
	when({ failure: "not-valid" }, (): Forward => Forward.create());

const badCall = (id: RuleId): readonly [Rule, Rule] => [
	// ruleid: no-literal-passed-to-codec
	GoodCodec.decode("hardcoded"),
	// ok: no-literal-passed-to-codec
	GoodCodec.decode(id),
];

const badSafe = (id: RuleId): readonly [unknown, unknown] => [
	// ruleid: no-safe-codec-calls
	GoodCodec.safeDecode(id),
	// ruleid: no-safe-codec-calls
	GoodCodec.safeEncode(Rule.of({ id })),
];

export {
	BadEnumCodec,
	BadLiteralCodec,
	BadStringCodec,
	badCall,
	badParam,
	badSafe,
	GoodCodec,
	matchCall,
};
