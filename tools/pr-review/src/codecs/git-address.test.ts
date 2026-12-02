import assert from "node:assert/strict";
import { test as it } from "node:test";
import { decodeTargetUrl } from "./domain-codecs.ts";
import { encodeGitAddress } from "./git-address.ts";

it("an address names the remote, the base and the head", () => {
	const url = decodeTargetUrl("https://host.test/change.git@main..feature");

	assert.deepEqual(encodeGitAddress(url), {
		remote: "https://host.test/change.git",
		base: "main",
		head: "feature",
	});
});

it("an address without a range is not encoded", () => {
	const plain = decodeTargetUrl("https://host.test/change");

	assert.throws(() => encodeGitAddress(plain));
});
