import { readFile } from "node:fs/promises";
import document from "../../../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import type { Rules } from "../../domain/rules.ts";
import { usageIn } from "../../perimeters/answer.ts";
import { rulebookOf } from "../../perimeters/rule-files.ts";
import { rulesOver } from "../../perimeters/rulebook.ts";

const textOf = (file: string): Promise<string> =>
	readFile(new URL(`../../${file}`, import.meta.url), "utf8");

const rules: Rules = rulesOver(
	rulebookOf(
		{
			rules: await textOf("rules/Rules.yaml"),
			principles: await textOf("rules/Principles.yaml"),
			definitions: await textOf("rules/Definitions.yaml"),
			probes: await textOf("probes/probes.yaml"),
		},
		usageIn(document),
	),
);

export { rules };
