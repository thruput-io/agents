import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { encode } from "../../codecs/adapters/git-address.ts";
import { UnknownFormat } from "../../domain/errors.ts";
import { TargetUrl } from "../../domain/target-url.ts";

it("a local path address names the repository path, the base and the head", () => {
	const url = TargetUrl.of("/repos/change.git@main..feature");

	assert.deepEqual(Effect.runSync(encode(url)), [
		"/repos/change.git",
		["main", "feature"],
	]);
});

it("a file URL address resolves to its local repository path", () => {
	const url = TargetUrl.of("file:///repos/change.git@main..feature");

	assert.equal(Effect.runSync(encode(url))[0], "/repos/change.git");
});

it("an address without a range or with an HTTP URL is not encoded", () => {
	const withoutRange = Effect.runSync(
		Effect.flip(encode(TargetUrl.of("/repos/change.git"))),
	);
	const remoteHttp = Effect.runSync(
		Effect.flip(
			encode(TargetUrl.of("https://host.test/change.git@main..feature")),
		),
	);

	assert.deepEqual([withoutRange, remoteHttp], [UnknownFormat, UnknownFormat]);
});
