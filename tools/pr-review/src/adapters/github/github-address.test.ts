import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { UnknownFormat } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { GitHubHost } from "./github-host.ts";

it("accepts a GitHub PR URL through GitHubHost.canHandle", () => {
	const host = GitHubHost.create({});
	const url = TargetUrl.of(
		"https://github.com/thruput-io/agents/pull/65/files?w=1#diff-1",
	);

	const handled = Effect.runSync(host.canHandle(url));

	assert.deepEqual(handled, url);
});

it("rejects non-GitHub URLs, local git ranges, and non-PR paths", () => {
	const host = GitHubHost.create({});
	const reject = (raw: string): UnknownFormat =>
		Effect.runSync(Effect.flip(host.canHandle(TargetUrl.of(raw))));

	assert.deepEqual(
		[
			reject("/repos/change.git@main..feature"),
			reject("https://github.com/thruput-io/agents/issues/65"),
			reject("https://example.com/thruput-io/agents/pull/65"),
			reject("not-a-url"),
		],
		[UnknownFormat, UnknownFormat, UnknownFormat, UnknownFormat],
	);
});
