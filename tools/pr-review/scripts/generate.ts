import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import $RefParser from "@apidevtools/json-schema-ref-parser";
import traverse from "json-schema-traverse";
import { generate } from "orval";
import { z } from "zod";

const FIRST_ARGUMENT = 2;
const GOVERNANCE = ["rules", "principles", "definitions"];
const [projectRoot] = z
	.tuple([z.string().min(1)])
	.parse(process.argv.slice(FIRST_ARGUMENT));
const root = resolve(projectRoot, "tools/pr-review");

const governance = resolve(projectRoot, "schemas/governance");
const Identified = z.object({ $id: z.string() });
const fileOfId = new Map(
	await Promise.all(
		readdirSync(governance).map(
			async (file: string): Promise<[string, string]> => {
				const path = resolve(governance, file);
				const schema = await import(path, { with: { type: "json" } });

				return [Identified.parse(schema.default).$id, path];
			},
		),
	),
);

const governanceFiles = {
	order: 1,
	canRead: ({ url }: { url: string }): boolean => fileOfId.has(url),
	read: ({ url }: { url: string }): string =>
		readFileSync(z.string().parse(fileOfId.get(url)), "utf8"),
};

rmSync(resolve(root, "src/generated"), { recursive: true, force: true });

const flattened = async (name: string): Promise<void> => {
	const schema = z.looseObject({}).parse(
		await $RefParser.dereference(resolve(governance, `${name}.schema.json`), {
			resolve: { governanceFiles, http: false },
		}),
	);

	traverse(schema, (part: object): void => {
		Reflect.deleteProperty(part, "$dynamicRef");
		Reflect.deleteProperty(part, "dependentSchemas");
		Reflect.deleteProperty(part, "uniqueItems");
	});

	writeFileSync(
		resolve(root, `schemas/${name}.g.schema.json`),
		`${JSON.stringify(schema)}\n`,
	);
};

await Promise.all(GOVERNANCE.map(flattened));

await generate(resolve(root, "orval.config.json"), root);
