import assert from "node:assert/strict";
import { test as it } from "node:test";
import { TargetUrlCodec } from "./domain-codecs.ts";
import { GitAddressCodec } from "./git-address.ts";

it("an address names the remote, the base and the head", () => {
	const url = TargetUrlCodec.decode(
		"https://host.test/change.git@main..feature",
	);

	assert.deepEqual(GitAddressCodec.encode(url), {
		remote: "https://host.test/change.git",
		base: "main",
		head: "feature",
	});
});

it("an address without a range is not encoded", () => {
	const plain = TargetUrlCodec.decode("https://host.test/change");

	assert.equal(GitAddressCodec.safeEncode(plain).success, false);
});
