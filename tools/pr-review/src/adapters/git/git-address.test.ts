import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	encodeGitRefs,
	encodeGitRepoPath,
} from "../../codecs/adapters/git-address.ts";
import { urlAt } from "../../domain/sample.test-support.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";

it("a local path address names the repository path, the base and the head", () => {
	const url = urlAt("/repos/change.git@main..feature");

	assert.deepEqual(
		[
			Effect.runSync(encodeGitRepoPath(url)),
			Effect.runSync(encodeGitRefs(url)),
		],
		["/repos/change.git", ["main", "feature"]],
	);
});

it("a file URL address resolves to its local repository path", () => {
	const url = urlAt("file:///repos/change.git@main..feature");

	assert.equal(Effect.runSync(encodeGitRepoPath(url)), "/repos/change.git");
});

it("an address without a range or with an HTTP URL is not encoded", () => {
	const withoutRange = Effect.runSync(
		Effect.flip(encodeGitRepoPath(urlAt("/repos/change.git"))),
	);
	const remoteHttp = Effect.runSync(
		Effect.flip(
			encodeGitRepoPath(urlAt("https://host.test/change.git@main..feature")),
		),
	);

	assert.deepEqual(
		[
			withoutRange instanceof UnknownFormat,
			remoteHttp instanceof UnknownFormat,
		],
		[true, true],
	);
});
