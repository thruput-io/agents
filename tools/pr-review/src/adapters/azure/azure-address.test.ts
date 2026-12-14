import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode } from "../../codecs/adapters/azure-address.ts";
import { UnknownFormat } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { createAzureClient } from "./azure-client.ts";
import { AzureHost } from "./azure-host.ts";

it("parses dev.azure.com PR URLs, strips query/hash, and derives PR, report, zipball, and vote URLs", () => {
	const url = TargetUrl.of(
		"https://dev.azure.com/org/proj/_git/repo/pullrequest/42?_a=files#top",
	);

	const target = Effect.runSync(encode(url, undefined));

	assert.deepEqual(
		[
			target.pullRequest().href,
			target.reportUrl().href,
			target.connectionDataUrl().href,
			target.voteUrl("rev-1").href,
			target.zipballUrl("sha1").searchParams.get("$format"),
		],
		[
			"https://dev.azure.com/org/proj/_apis/git/repositories/repo/pullRequests/42?api-version=7.1",
			"https://dev.azure.com/org/proj/_apis/git/repositories/repo/pullRequests/42/threads?api-version=7.1",
			"https://dev.azure.com/org/_apis/connectionData?api-version=7.1-preview.1",
			"https://dev.azure.com/org/proj/_apis/git/repositories/repo/pullRequests/42/reviewers/rev-1?api-version=7.1",
			"zip",
		],
	);
});

it("parses visualstudio.com and configured AZURE_DEVOPS_API_URL PR URLs", () => {
	const legacy = Effect.runSync(
		encode(
			TargetUrl.of("https://org.visualstudio.com/proj/_git/repo/pullrequest/9"),
			undefined,
		),
	);
	const custom = Effect.runSync(
		encode(
			TargetUrl.of("http://127.0.0.1:4322/org/proj/_git/repo/pullrequest/9"),
			"http://127.0.0.1:4322",
		),
	);

	assert.deepEqual(
		[legacy.pullRequest().href, custom.pullRequest().href],
		[
			"https://dev.azure.com/org/proj/_apis/git/repositories/repo/pullRequests/9?api-version=7.1",
			"http://127.0.0.1:4322/org/proj/_apis/git/repositories/repo/pullRequests/9?api-version=7.1",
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
