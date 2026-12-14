import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode } from "../../codecs/adapters/azure-address.ts";
import { UnknownFormat } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { createAzureClient } from "./azure-client.ts";
import { AzureHost } from "./azure-host.ts";

const PRIMARY_PR = 42;
const LEGACY_PR = 9;

it("parses dev.azure.com PR URLs, strips query/hash, and extracts coordinates", () => {
	const url = TargetUrl.of(
		`https://dev.azure.com/org/proj/_git/repo/pullrequest/${PRIMARY_PR}?_a=files#top`,
	);

	const target = Effect.runSync(encode(url, undefined));

	assert.deepEqual(target.coordinates(), ["org", "proj", "repo", PRIMARY_PR]);
});

it("parses visualstudio.com and configured AZURE_DEVOPS_API_URL PR URLs", () => {
	const legacy = Effect.runSync(
		encode(
			TargetUrl.of(
				`https://org.visualstudio.com/proj/_git/repo/pullrequest/${LEGACY_PR}`,
			),
			undefined,
		),
	);
	const custom = Effect.runSync(
		encode(
			TargetUrl.of(
				`http://127.0.0.1:4322/org/proj/_git/repo/pullrequest/${LEGACY_PR}`,
			),
			"http://127.0.0.1:4322",
		),
	);

	assert.deepEqual(
		[legacy.coordinates(), custom.coordinates()],
		[
			["org", "proj", "repo", LEGACY_PR],
			["org", "proj", "repo", LEGACY_PR],
		],
	);
});

it("rejects non-Azure URLs, GitHub PRs, and invalid paths", () => {
	const host = AzureHost.create(createAzureClient());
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
