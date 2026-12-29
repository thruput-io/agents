import type { Options } from "orval";
import { azureClient, githubClient } from "./orval.client.ts";

type ClientInput = (typeof githubClient)["input"];

const buildMock = (
	input: ClientInput,
	baseUrl: string,
	target: string,
): Options => ({
	input: {
		target: input.target,
		filters: {
			mode: "include",
			operationIds: input.filters.operationIds,
		},
	},
	output: {
		client: "fetch",
		mode: "single",
		baseUrl,
		target,
	},
});

const githubMocks: Options = buildMock(
	githubClient.input,
	"https://api.github.com",
	"mock-server/generated/github-mocks.ts",
);

const azureMocks: Options = buildMock(
	azureClient.input,
	"https://dev.azure.com",
	"mock-server/generated/azure-mocks.ts",
);

export { azureMocks, githubMocks };
