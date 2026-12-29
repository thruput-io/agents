import type { Options } from "orval";

const GOV = "https://thruput.se/agents/schemas/governance";
const CHANGE_REF =
	"https://thruput.se/agents/schemas/review/change.schema.json";
const CORE = [
	"rules",
	"principles",
	"rationales",
	"definitions",
	"entry",
	"id",
	"axioms",
].map((name) => `${GOV}/${name}.schema.json`);

const SHARED_REFS: readonly string[] = [
	"./context.schema.json",
	"./ledger.schema.json",
	...CORE,
	CHANGE_REF,
];

const ZOD = {
	version: 4 as const,
	generateReusableSchemas: true,
	generateXor: true,
	exactOptional: true,
};

const [main, sub, domain, definitions] = (
	[
		[
			"schemas/review-tool.openapi.json",
			"src/generated/client/review-tool.g.ts",
			[...SHARED_REFS, "./threads.schema.json"],
			{
				generateEachHttpStatus: true,
				generateCompanionTypes: true,
				unsupported: "warn",
			},
		],
		[
			"schemas/review-tool-probe.openapi.json",
			"src/generated/client/review-tool-probe.g.ts",
			SHARED_REFS,
			{
				generateEachHttpStatus: true,
				generateCompanionTypes: true,
				unsupported: "warn",
			},
		],
		[
			"schemas/domain.openapi.json",
			"src/generated/domain/domain.g.ts",
			[
				...SHARED_REFS,
				"./probes-file.schema.json",
				"./threads.schema.json",
				...["values", "standards", "taxonomy"].map(
					(name) => `${GOV}/${name}.schema.json`,
				),
			],
			{ unsupported: "warn" },
		],
		[
			"schemas/definitions.openapi.json",
			"src/generated/domain/definitions.g.ts",
			["definitions", "id"].map((name) => `${GOV}/${name}.schema.json`),
			{ unsupported: "warn" },
		],
	] as const
).map(
	([input, target, allow, extra]): Options => ({
		input: {
			target: input,
			parserOptions: { externalRefs: { allow: [...allow] } },
		},
		output: {
			client: "zod",
			mode: "single",
			target,
			override: { zod: { ...ZOD, ...extra } },
		},
	}),
);

export { definitions, domain, main, sub };
