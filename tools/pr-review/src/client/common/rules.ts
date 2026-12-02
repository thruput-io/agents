import { readFile } from "node:fs/promises";
import document from "../../../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import { RulebookCodec } from "../../codecs/rulebook.ts";
import type { Rules } from "../../domain/rules.ts";
import type { YamlText } from "../../generated/client/yaml-text.g.ts";
import type { WorkdirPath } from "../../generated/domain/workdir-path.g.ts";
import { usageIn } from "./answer.ts";
import { rulebookOf } from "./rule-files.ts";

const textOf = (file: WorkdirPath): Promise<YamlText> =>
	readFile(new URL(`../../${file}`, import.meta.url), "utf8");

const rules: Rules = RulebookCodec.decode(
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
