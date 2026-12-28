import type { Options } from "orval";

const entries: [string, string[], string, string][] = [
	[
		"https://raw.githubusercontent.com/github/rest-api-description/main/descriptions/api.github.com/api.github.com.json",
		["pulls/get", "pulls/create-review", "repos/download-zipball-archive"],
		"https://api.github.com",
		"mock-server/generated/github-mocks.ts",
	],
	[
		"../../skills/pr-review/references/hosts/azure-devops-git.json",
		[
			"Pull Requests_Get Pull Request",
			"Pull Request Attachments_Create",
			"Pull Request Threads_Create",
			"Pull Request Reviewers_Create Pull Request Reviewer",
			"Items_List",
		],
		"https://dev.azure.com",
		"mock-server/generated/azure-mocks.ts",
	],
];

const [githubMocks, azureMocks] = entries.map(
	([input, operationIds, baseUrl, target]): Options => ({
		input: {
			target: input,
			filters: { mode: "include", operationIds },
		},
		output: {
			client: "fetch",
			mode: "single",
			baseUrl,
			target,
		},
	}),
);

export { azureMocks, githubMocks };
