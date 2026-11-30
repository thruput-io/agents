import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Rulebook } from "../../generated/perimeters/rulebook.g.ts";
import { rulebookOf } from "../../perimeters/rule-files.ts";

const textIn =
	(skill: string) =>
	(file: string): Promise<string> =>
		readFile(join(skill, file), "utf8");

const rulebookIn = async (
	skill: string,
	usage: readonly string[],
): Promise<Rulebook> => {
	const text = textIn(skill);
	const [rules, principles, definitions, probes] = await Promise.all([
		text("rules/Rules.yaml"),
		text("rules/Principles.yaml"),
		text("rules/Definitions.yaml"),
		text("probes/probes.yaml"),
	]);

	return rulebookOf({ rules, principles, definitions, probes }, usage);
};

export { rulebookIn };
