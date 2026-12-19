import type { Options, OverrideOutput } from "orval";

const MOCK = { inline: true, generators: [{ type: "faker" as const }] };
const MOCK_OVERRIDE = { exactOptional: true, required: true };

const entries: [string, string[], string, string, OverrideOutput][] = [
	[
		"https://raw.githubusercontent.com/github/rest-api-description/main/descriptions/api.github.com/api.github.com.json",
		["pulls/get", "pulls/create-review", "repos/download-zipball-archive"],
		"https://api.github.com",
		"mock-server/generated/github-mocks.ts",
		{
			contentType: {
				exclude: [
					"",
					"application/vnd.github.diff",
					"application/vnd.github.patch",
				],
			},
		},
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
		{},
	],
];

const [githubMocks, azureMocks] = entries.map(
	([input, operationIds, baseUrl, target, extra]): Options => ({
		input: {
			target: input,
			filters: { mode: "include", operationIds },
		},
		output: {
			client: "fetch",
			mode: "single",
			baseUrl,
			target,
			mock: MOCK,
			override: { ...extra, mock: MOCK_OVERRIDE },
		},
	}),
);

export { azureMocks, githubMocks };
