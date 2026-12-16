import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode } from "../../codecs/adapters/github-address.ts";
import { UnknownFormat } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { createGitHubClient } from "./github-client.ts";
import { GitHubHost } from "./github-host.ts";
import { GitHubToken } from "./github-token.ts";

const PUBLIC_PR = 65;

it("parses a GitHub PR URL, strips trailing path/query/hash, and extracts coordinates", () => {
	const url = TargetUrl.of(
		`https://github.com/thruput-io/agents/pull/${PUBLIC_PR}/files?w=1#diff-1`,
	);

	const coords = Effect.runSync(encode(url));

	assert.deepEqual(coords, ["thruput-io", "agents", PUBLIC_PR]);
});

it("rejects non-GitHub URLs, local git ranges, and non-PR paths", () => {
	const host = GitHubHost.create(createGitHubClient(GitHubToken.from("")));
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
