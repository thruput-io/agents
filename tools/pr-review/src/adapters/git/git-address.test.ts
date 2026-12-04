import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	encodeGitCloneArgs,
	encodeGitDiffArgs,
	encodeGitRemoteArgs,
} from "../../codecs/adapters/git-address.ts";
import { urlAt } from "../../domain/sample.test-support.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";

it("an address names the remote, the base and the head", () => {
	const url = urlAt("https://host.test/change.git@main..feature");

	assert.deepEqual(
		[
			Effect.runSync(encodeGitRemoteArgs(url)),
			Effect.runSync(encodeGitCloneArgs(url)),
			Effect.runSync(encodeGitDiffArgs(url)),
		],
		[
			["https://host.test/change.git", "main", "feature"],
			["https://host.test/change.git", ["--branch", "feature"]],
			["origin/main...origin/feature"],
		],
	);
});

it("an address without a range is not encoded", () => {
	const plain = urlAt("https://host.test/change");
	const failed = Effect.runSync(Effect.flip(encodeGitRemoteArgs(plain)));

	assert.equal(failed instanceof UnknownFormat, true);
});
