import { readFileSync, writeFileSync } from "node:fs";

const rulesPath = "./schemas/governance/rules.schema.json";
const rules = JSON.parse(readFileSync(rulesPath, "utf8"));
const rule = rules.$defs.Rule;
rules.$defs.Rule = {
	description: rule.description,
	allOf: [
		{ $ref: "entry.schema.json#/$defs/Entry" },
		{ type: "object", required: rule.required, properties: rule.properties },
	],
};
const dp = rules.$defs.DefinedProse;
rules.$defs.DefinedProse = {
	description: dp.description,
	allOf: [
		{ $ref: "definitions.schema.json#/$defs/Prose" },
		{ type: "string", $dynamicRef: "#CitedDefinition", pattern: dp.pattern },
	],
};
writeFileSync(rulesPath, `${JSON.stringify(rules, null, 2)}\n`);

const principlesPath = "./schemas/governance/principles.schema.json";
const principles = JSON.parse(readFileSync(principlesPath, "utf8"));
const principle = principles.$defs.Principle;
principles.$defs.Principle = {
	description: principle.description,
	allOf: [
		{ $ref: "entry.schema.json#/$defs/Entry" },
		{ type: "object", properties: principle.properties },
	],
};
writeFileSync(principlesPath, `${JSON.stringify(principles, null, 2)}\n`);

const rationalesPath = "./schemas/governance/rationales.schema.json";
const rationales = JSON.parse(readFileSync(rationalesPath, "utf8"));
const rationale = rationales.$defs.Rationale;
rationales.$defs.Rationale = {
	description: rationale.description,
	allOf: [
		{ $ref: "entry.schema.json#/$defs/Entry" },
		{ type: "object", properties: rationale.properties },
	],
};
writeFileSync(rationalesPath, `${JSON.stringify(rationales, null, 2)}\n`);
