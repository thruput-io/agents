import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { codegen } from "@graphql-codegen/core";
import { plugin as typescript } from "@graphql-codegen/typescript";
import { plugin as typescriptOperations } from "@graphql-codegen/typescript-operations";
import { parse } from "graphql";

const GITHUB_GRAPHQL_SPEC =
	"https://docs.github.com/public/fpt/schema.docs.graphql";
const GITHUB_GRAPHQL_OUT = "src/generated/adapters/github/graphql.ts";
const OBJECT_ID_SCALAR = "GitObjectID";
const TEXT_SCALAR = "String";

const scalarAliasesPlugin = {
	plugin: (): string =>
		[
			`export type GitHubText = Scalars["${TEXT_SCALAR}"]["input"];`,
			`export type GitObjectId = Scalars["${OBJECT_ID_SCALAR}"]["input"];`,
			"",
		].join("\n"),
};

const generateGitHubGraphql = async (): Promise<void> => {
	const response = await fetch(GITHUB_GRAPHQL_SPEC);
	const sdl = await response.text();
	const output = await codegen({
		filename: GITHUB_GRAPHQL_OUT,
		schema: parse(sdl),
		documents: [],
		config: {
			onlyOperationTypes: true,
			enumsAsTypes: true,
			skipTypename: true,
			scalars: Object.fromEntries([
				[OBJECT_ID_SCALAR, "string"],
				["URI", "string"],
			]),
		},
		plugins: [
			{ typescript: {} },
			{ typescriptOperations: {} },
			{ scalarAliases: {} },
		],
		pluginMap: {
			typescript: { plugin: typescript },
			typescriptOperations: { plugin: typescriptOperations },
			scalarAliases: scalarAliasesPlugin,
		},
	});
	await mkdir(dirname(GITHUB_GRAPHQL_OUT), { recursive: true });
	await writeFile(GITHUB_GRAPHQL_OUT, output, "utf8");
};

export { generateGitHubGraphql };
