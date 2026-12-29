import type { InputOptions, Options, OutputOptions } from "orval";
import { generateGitHubGraphql } from "./codegen.ts";

interface FilteredInput extends InputOptions {
	readonly target: InputOptions["target"];
	readonly filters: {
		readonly mode: "include";
		readonly operationIds: string[];
	};
}

interface ProjectConfig extends Options {
	readonly input: FilteredInput;
	readonly output: OutputOptions;
}

const GITHUB_SPEC =
	"https://raw.githubusercontent.com/github/rest-api-description/main/descriptions/api.github.com/api.github.com.json";
const AZURE_GIT_SPEC =
	"https://raw.githubusercontent.com/MicrosoftDocs/vsts-rest-api-specs/master/specification/git/7.1/git.json";

const stripMsExamples = (key: string, value: unknown): unknown => {
	if (key.length >= 0 && typeof value === "object" && value !== null) {
		Reflect.deleteProperty(value, "x-ms-examples");
		if (Reflect.get(value, "operationId") === "Items_List") {
			Reflect.set(value, "produces", ["application/zip"]);
			Reflect.set(value, "responses", {
				"200": { description: "zip", schema: { type: "file" } },
			});
		}
	}
	return value;
};

const fetchAzureSpec = async (url: string): Promise<InputOptions["target"]> => {
	const response = await fetch(url);
	const raw = await response.text();
	const parsed: InputOptions["target"] = JSON.parse(raw, stripMsExamples);
	return parsed;
};

const buildProject = (
	input: FilteredInput,
	[target, runtime]: [string, string],
	extra: Partial<OutputOptions>,
): ProjectConfig => ({
	input,
	output: {
		client: "fetch",
		mode: "single",
		baseUrl: { runtime },
		target,
		...extra,
	},
});

const azureGitSpec: InputOptions["target"] =
	await fetchAzureSpec(AZURE_GIT_SPEC);

const githubClient: ProjectConfig = {
	...buildProject(
		{
			target: GITHUB_SPEC,
			filters: {
				mode: "include",
				operationIds: [
					"pulls/get",
					"pulls/create-review",
					"repos/download-zipball-archive",
				],
			},
		},
		[
			"src/generated/adapters/github/client.g.ts",
			"process.env['GITHUB_API_URL'] || 'https://api.github.com'",
		],
		{
			override: {
				contentType: {
					exclude: [
						"",
						"application/vnd.github.diff",
						"application/vnd.github.patch",
					],
				},
			},
		},
	),
	hooks: {
		afterAllFilesWrite: generateGitHubGraphql,
	},
};

const azureClient: ProjectConfig = buildProject(
	{
		target: azureGitSpec,
		filters: {
			mode: "include",
			operationIds: [
				"Pull Requests_Get Pull Request",
				"Pull Request Attachments_Create",
				"Pull Request Threads_Create",
				"Pull Request Reviewers_Create Pull Request Reviewer",
				"Items_List",
			],
		},
	},
	[
		"src/generated/adapters/azure/client.g.ts",
		"process.env['AZURE_DEVOPS_API_URL'] || 'https://dev.azure.com'",
	],
	{},
);

export { azureClient, githubClient };
