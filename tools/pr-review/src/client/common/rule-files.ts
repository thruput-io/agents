import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { Effect } from "effect";
import type { z } from "zod";
import definitionsSchema from "../../../schemas/definitions.g.schema.json" with {
	type: "json",
};
import principlesSchema from "../../../schemas/principles.g.schema.json" with {
	type: "json",
};
import probesFileSchema from "../../../schemas/probes-file.schema.json" with {
	type: "json",
};
import rulesSchema from "../../../schemas/rules.g.schema.json" with {
	type: "json",
};
import { notValid } from "../../codecs/main/status-response.ts";
import { decodeTermSlug } from "../../codecs/sub/define-request.ts";
import { decodeDefinitionText } from "../../codecs/sub/define-response.ts";
import { encodeSessionPlace } from "../../codecs/sub/instructions-response.ts";
import type { Defined, NotValid, Session } from "../../domain/index.ts";
import type { UsageLine } from "../../generated/client/cli-io.g.ts";
import definitionsData from "../../generated/client/definitions.g.json" with {
	type: "json",
};
import type { Definitions } from "../../generated/client/definitions.g.ts";
import principlesData from "../../generated/client/principles.g.json" with {
	type: "json",
};
import type {
	Principle,
	Principles,
} from "../../generated/client/principles.g.ts";
import probesData from "../../generated/client/probes.g.json" with {
	type: "json",
};
import type {
	ProbeEntry,
	ProbesFile,
	ProbeTask,
} from "../../generated/client/probes-file.g.ts";
import rationalesData from "../../generated/client/rationales.g.json" with {
	type: "json",
};
import type { Rationale } from "../../generated/client/rationales.g.ts";
import type { RulesBody } from "../../generated/client/review-tool-probe.g.ts";
import rulesData from "../../generated/client/rules.g.json" with {
	type: "json",
};
import type { Rules as RulesDocument } from "../../generated/domain/rules.g.ts";

interface RuleDocuments {
	readonly rules: object;
	readonly principles: object;
	readonly rationales: object;
	readonly definitions: object;
	readonly probes: object;
}

interface LoadedRationale extends Rationale {
	readonly body: Principle["body"];
}

interface LoadedRationales {
	readonly rationales: readonly LoadedRationale[];
}

interface ValidatedRulebook {
	readonly rules: RulesDocument["rules"];
	readonly principles: Principles["principles"];
	readonly rationales: readonly LoadedRationale[];
	readonly definitions: Definitions["definitions"];
	readonly assigned: ProbesFile;
	readonly usage: readonly UsageLine[];
}

const ajv = new Ajv2020({ strict: false });
ajv.addSchema(rulesSchema, "rules.g.schema.json");
ajv.addSchema(principlesSchema, "principles.g.schema.json");

const checkRules = ajv.compile<RulesDocument>(rulesSchema);
const checkPrinciples = ajv.compile<Principles>(principlesSchema);
const checkRationales = ajv.compile<LoadedRationales>({
	$ref: "principles.g.schema.json#/$defs/https:~1~1thruput.se~1agents~1schemas~1governance~1rationales.schema.json",
});
const checkDefinitions = ajv.compile<Definitions>(definitionsSchema);
const checkProbes = ajv.compile<ProbesFile>(probesFileSchema);

const validated = <Shape extends object>(
	check: (value: object) => value is Shape,
	raw: object,
): Effect.Effect<Shape, NotValid> =>
	Effect.succeed(raw).pipe(Effect.filterOrFail(check, notValid));

const bundledRuleDocuments: RuleDocuments = {
	rules: rulesData,
	principles: principlesData,
	rationales: rationalesData,
	definitions: definitionsData,
	probes: probesData,
};

const rulebookOf = (
	documents: RuleDocuments,
	usage: readonly UsageLine[],
): Effect.Effect<ValidatedRulebook, NotValid> =>
	Effect.all({
		rulesDoc: validated(checkRules, documents.rules),
		principlesDoc: validated(checkPrinciples, documents.principles),
		rationalesDoc: validated(checkRationales, documents.rationales),
		definitionsDoc: validated(checkDefinitions, documents.definitions),
		assigned: validated(checkProbes, documents.probes),
	}).pipe(
		Effect.map(
			({
				rulesDoc,
				principlesDoc,
				rationalesDoc,
				definitionsDoc,
				assigned,
			}): ValidatedRulebook => ({
				rules: rulesDoc.rules,
				principles: principlesDoc.principles,
				rationales: rationalesDoc.rationales,
				definitions: definitionsDoc.definitions,
				assigned,
				usage: usage.filter(
					(line: UsageLine) => !line.startsWith("instructions "),
				),
			}),
		),
	);

const defined = (
	id: ProbeTask,
	text: ProbeTask,
): Effect.Effect<Defined, NotValid> =>
	decodeTermSlug(id).pipe(
		Effect.map((term): Defined => [term, decodeDefinitionText(text.trim())]),
	);

const glossaryOf = (
	loaded: ValidatedRulebook,
): Effect.Effect<readonly Defined[], NotValid> =>
	Effect.all([
		...loaded.definitions.map(({ id, specification }) =>
			defined(id, specification),
		),
		...loaded.principles.map(({ id, parent, body }) =>
			defined(id, `Parent: ${parent}\n${body.trim()}`),
		),
		...loaded.rationales.map(({ id, parent, body }) =>
			defined(id, `Parent: ${parent}\n${body.trim()}`),
		),
		...loaded.rules.map(({ id, parent, body }) =>
			defined(id, `Parent: ${parent}\n${body.trim()}`),
		),
	]);

const contextFor = (
	entry: ProbeEntry,
	session: Session,
): Effect.Effect<ProbeTask, NotValid> => {
	if (entry.surface === "repo") {
		return encodeSessionPlace(session).pipe(
			Effect.map((directory): ProbeTask => {
				const repoPath = join(directory, "repo");

				return `${entry.task}. Repository path: ${repoPath}`;
			}),
		);
	}

	return Effect.succeed(entry.task);
};

const usageFor = (
	usage: readonly UsageLine[],
	handle: z.output<typeof RulesBody.shape.probe>,
): readonly UsageLine[] =>
	usage
		.filter((line: UsageLine) => !line.startsWith("instructions "))
		.map((line: UsageLine): UsageLine => line.replaceAll("<probe>", handle));

export type { ValidatedRulebook };
export { bundledRuleDocuments, contextFor, glossaryOf, rulebookOf, usageFor };
