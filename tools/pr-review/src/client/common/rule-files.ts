import { ProbesFile } from "../../generated/client/probes-file.g.ts";
import { Rulebook } from "../../generated/client/rulebook.g.ts";
import { Definitions } from "../../generated/domain/definitions.g.ts";
import { Principles } from "../../generated/domain/principles.g.ts";
import { Rules } from "../../generated/domain/rules.g.ts";
import type { UsageLine } from "../../generated/domain/usage-line.g.ts";
import { type YamlText, yamlOf } from "./yaml.ts";

interface RuleTexts {
	readonly rules: YamlText;
	readonly principles: YamlText;
	readonly definitions: YamlText;
	readonly probes: YamlText;
}

const RulesText = yamlOf(Rules);
const PrinciplesText = yamlOf(Principles);
const DefinitionsText = yamlOf(Definitions);
const ProbesText = yamlOf(ProbesFile);

const rulebookOf = (texts: RuleTexts, usage: readonly UsageLine[]): Rulebook =>
	Rulebook.parse({
		rules: RulesText.decode(texts.rules).rules,
		principles: PrinciplesText.decode(texts.principles).principles,
		definitions: DefinitionsText.decode(texts.definitions).definitions,
		assigned: ProbesText.decode(texts.probes),
		usage,
	});

export { rulebookOf };
