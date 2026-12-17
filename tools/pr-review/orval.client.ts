import type { InputOptions, Options, OutputOptions } from "orval";

const entries: [InputOptions, string, string, Partial<OutputOptions>][] = [
	[
		{
			target:
				"https://raw.githubusercontent.com/github/rest-api-description/main/descriptions/api.github.com/api.github.com.json",
			filters: {
				mode: "include",
				operationIds: [
					"pulls/get",
					"pulls/create-review",
					"repos/download-zipball-archive",
				],
			},
		},
		"src/generated/adapters/github/client.g.ts",
		"process.env['GITHUB_API_URL'] || 'https://api.github.com'",
		{
			mock: { inline: true, generators: [{ type: "faker" }] },
			override: {
				contentType: {
					exclude: [
						"",
						"application/vnd.github.diff",
						"application/vnd.github.patch",
					],
				},
				mock: { exactOptional: true, required: true },
			},
		},
	],
	[
		{
			target: "../../skills/pr-review/references/hosts/azure-devops-git.json",
			filters: {
				mode: "include",
				tags: [
					"Pull Requests",
					"Pull Request Threads",
					"Pull Request Reviewers",
					"Pull Request Attachments",
					"Items",
				],
			},
		},
		"src/generated/adapters/azure/client.g.ts",
		"process.env['AZURE_DEVOPS_API_URL'] || 'https://dev.azure.com'",
		{},
	],
];

const [githubClient, azureClient] = entries.map(
	([input, target, runtime, extra]): Options => ({
		input,
		output: {
			client: "fetch",
			mode: "single",
			baseUrl: { runtime },
			target,
			...extra,
		},
	}),
);

export { azureClient, githubClient };
