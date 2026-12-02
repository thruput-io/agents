import { parse } from "yaml";
import { Rulebook } from "../../generated/codecs/rulebook.g.ts";
import type { YamlText } from "../../generated/codecs/yaml-text.g.ts";
import type { UsageLine } from "../../generated/domain/usage-line.g.ts";

interface RuleTexts {
	readonly rules: YamlText;
	readonly principles: YamlText;
	readonly definitions: YamlText;
	readonly probes: YamlText;
}

const rulebookOf = (texts: RuleTexts, usage: readonly UsageLine[]): Rulebook =>
	Rulebook.parse({
		rules: parse(texts.rules)?.rules,
		principles: parse(texts.principles)?.principles,
		definitions: parse(texts.definitions)?.definitions,
		assigned: parse(texts.probes),
		usage,
	});

export { rulebookOf };
