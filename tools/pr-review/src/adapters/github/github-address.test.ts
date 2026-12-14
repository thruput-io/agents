import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode } from "../../codecs/adapters/github-address.ts";
import { UnknownFormat } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { createGitHubClient } from "./github-client.ts";
import { GitHubHost } from "./github-host.ts";

it("parses a GitHub PR URL, strips trailing path/query/hash, and derives PR, report, and zipball URLs", () => {
	const url = TargetUrl.of(
		"https://github.com/thruput-io/agents/pull/65/files?w=1#diff-1",
	);

	const target = Effect.runSync(encode(url, undefined));

	assert.deepEqual(
		[
			target.pullRequest().href,
			target.reportUrl().href,
			target.zipballUrl("abc123").href,
		],
		[
			"https://api.github.com/repos/thruput-io/agents/pulls/65",
			"https://api.github.com/repos/thruput-io/agents/pulls/65/reviews",
			"https://api.github.com/repos/thruput-io/agents/zipball/abc123",
		],
	);
});

it("accepts a PR URL matching configured GITHUB_API_URL origin", () => {
	const url = TargetUrl.of("http://127.0.0.1:4321/org/repo/pull/7");

	const target = Effect.runSync(encode(url, "http://127.0.0.1:4321"));

	assert.deepEqual(
		[target.pullRequest().href, target.reportUrl().href],
		[
			"http://127.0.0.1:4321/repos/org/repo/pulls/7",
			"http://127.0.0.1:4321/repos/org/repo/pulls/7/reviews",
		],
	);
});

it("rejects non-GitHub URLs, local git ranges, and non-PR paths", () => {
	const host = GitHubHost.create(createGitHubClient());
	const cases = [
		TargetUrl.of("/repos/change.git@main..feature"),
		TargetUrl.of("https://github.com/thruput-io/agents/issues/65"),
		TargetUrl.of("https://example.com/thruput-io/agents/pull/65"),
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
