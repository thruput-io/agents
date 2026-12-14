import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode } from "../../codecs/adapters/github-address.ts";
import { UnknownFormat } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { createGitHubClient } from "./github-client.ts";
import { GitHubHost } from "./github-host.ts";

const PUBLIC_PR = 65;
const CUSTOM_PR = 7;

it("parses a GitHub PR URL, strips trailing path/query/hash, and extracts coordinates", () => {
	const url = TargetUrl.of(
		`https://github.com/thruput-io/agents/pull/${PUBLIC_PR}/files?w=1#diff-1`,
	);

	const target = Effect.runSync(encode(url, undefined));

	assert.deepEqual(target.coordinates(), ["thruput-io", "agents", PUBLIC_PR]);
});

it("accepts a PR URL matching configured GITHUB_API_URL origin", () => {
	const url = TargetUrl.of(`http://127.0.0.1:4321/org/repo/pull/${CUSTOM_PR}`);

	const target = Effect.runSync(encode(url, "http://127.0.0.1:4321"));

	assert.deepEqual(target.coordinates(), ["org", "repo", CUSTOM_PR]);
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
