import { execFileSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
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

rmSync(resolve(root, "src/generated"), { recursive: true, force: true });

const flattened = async (name: string): Promise<void> => {
	const file = resolve(root, `schemas/${name}.g.schema.json`);

	writeFileSync(
		file,
		execFileSync("npx", [
			"--yes",
			"@sourcemeta/jsonschema@17.0.0",
			"bundle",
			resolve(governance, `${name}.schema.json`),
			"--resolve",
			governance,
			"--without-id",
		]),
	);

	const schema = z.looseObject({}).parse(await $RefParser.dereference(file));

	traverse(schema, (part: object): void => {
		Reflect.deleteProperty(part, "$dynamicRef");
		Reflect.deleteProperty(part, "dependentSchemas");
		Reflect.deleteProperty(part, "uniqueItems");
	});

	writeFileSync(file, `${JSON.stringify(schema)}\n`);
};

await Promise.all(GOVERNANCE.map(flattened));

await generate(resolve(root, "orval.config.json"), root);
