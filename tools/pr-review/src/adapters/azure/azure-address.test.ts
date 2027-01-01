import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { UnknownFormat } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { AzureHost } from "./azure-host.ts";

it("accepts a dev.azure.com PR URL through AzureHost.canHandle", () => {
	const host = AzureHost.create({});
	const url = TargetUrl.of(
		"https://dev.azure.com/org/proj/_git/repo/pullrequest/42?_a=files#top",
	);

	const handled = Effect.runSync(host.canHandle(url));

	assert.deepEqual(handled, url);
});

it("rejects non-Azure URLs, GitHub PRs, and invalid paths", () => {
	const host = AzureHost.create({});
	const reject = (raw: string): UnknownFormat =>
		Effect.runSync(Effect.flip(host.canHandle(TargetUrl.of(raw))));

	assert.deepEqual(
		[
			reject("https://github.com/org/repo/pull/65"),
			reject("/repos/change.git@main..feature"),
			reject("https://dev.azure.com/org/proj/_git/repo/commits"),
			reject("not-a-url"),
		],
		[UnknownFormat, UnknownFormat, UnknownFormat, UnknownFormat],
	);
});
