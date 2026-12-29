import type { InputOptions, Options } from "orval";
import { azureClient, githubClient } from "./orval.client.ts";

const entries: [InputOptions["target"], string[], string, string][] = [
	[
		githubClient.input.target,
		githubClient.input.filters.operationIds,
		"https://api.github.com",
		"mock-server/generated/github-mocks.ts",
	],
	[
		azureClient.input.target,
		azureClient.input.filters.operationIds,
		"https://dev.azure.com",
		"mock-server/generated/azure-mocks.ts",
	],
];

const [githubMocks, azureMocks] = entries.map(
	([target, operationIds, baseUrl, out]): Options => ({
		input: {
			target,
			filters: { mode: "include", operationIds },
		},
		output: {
			client: "fetch",
			mode: "single",
			baseUrl,
			target: out,
		},
	}),
);

export { azureMocks, githubMocks };
