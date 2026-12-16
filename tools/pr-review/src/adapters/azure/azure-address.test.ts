import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode } from "../../codecs/adapters/azure-address.ts";
import { UnknownFormat } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { createAzureClient } from "./azure-client.ts";
import { AzureHost } from "./azure-host.ts";
import { AzureToken } from "./azure-token.ts";

const PRIMARY_PR = 42;

it("parses dev.azure.com PR URLs, strips query/hash, and extracts coordinates", () => {
	const url = TargetUrl.of(
		`https://dev.azure.com/org/proj/_git/repo/pullrequest/${PRIMARY_PR}?_a=files#top`,
	);

	const coords = Effect.runSync(encode(url));

	assert.deepEqual(coords, ["org", "proj", "repo", PRIMARY_PR]);
});

it("rejects non-Azure URLs, GitHub PRs, and invalid paths", () => {
	const host = AzureHost.create(createAzureClient(AzureToken.from("")));
	const cases = [
		TargetUrl.of("https://github.com/org/repo/pull/65"),
		TargetUrl.of("/repos/change.git@main..feature"),
		TargetUrl.of("https://dev.azure.com/org/proj/_git/repo/commits"),
		TargetUrl.of("not-a-url"),
	];

	const results = cases.map((url) =>
		Effect.runSync(Effect.flip(host.canHandle(url))),
	);

	assert.deepEqual(results, [
		UnknownFormat,
		UnknownFormat,
		UnknownFormat,
		UnknownFormat,
	]);
});
