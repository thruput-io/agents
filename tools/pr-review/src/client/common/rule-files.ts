import { Definitions } from "../../generated/domain/definitions.g.ts";
import { Principles } from "../../generated/domain/principles.g.ts";
import { Rules } from "../../generated/domain/rules.g.ts";
import { ProbesFile } from "../../generated/perimeters/probes-file.g.ts";
import { Rulebook } from "../../generated/perimeters/rulebook.g.ts";
import { yamlOf } from "./yaml.ts";

interface RuleTexts {
	readonly rules: string;
	readonly principles: string;
	readonly definitions: string;
	readonly probes: string;
}

const RulesText = yamlOf(Rules);
const PrinciplesText = yamlOf(Principles);
const DefinitionsText = yamlOf(Definitions);
const ProbesText = yamlOf(ProbesFile);

const rulebookOf = (texts: RuleTexts, usage: readonly string[]): Rulebook =>
	Rulebook.parse({
		rules: RulesText.decode(texts.rules).rules,
		principles: PrinciplesText.decode(texts.principles).principles,
		definitions: DefinitionsText.decode(texts.definitions).definitions,
		assigned: ProbesText.decode(texts.probes),
		usage,
	});

export { rulebookOf };
