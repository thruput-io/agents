import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { snapshotsOf } from "../../adapters/shared/host-fetch.test-support.ts";
import type { Archive } from "../../domain/archive.ts";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import { Review } from "../../domain/review.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { decode, encode } from "./git-address.ts";

const LOCAL_URL = TargetUrl.of("/repos/change.git@main..feature");
const FILE_URL = TargetUrl.of("file:///repos/change.git@main..feature");
const BASE_BYTE = 12;
const HEAD_BYTE = 24;

const bytesOf = (archive: Archive): Uint8Array =>
	archive.readBytes((bytes) => bytes);

it("encodes local paths and file URLs into frozen GitTargetUrl values", () => {
	const localTarget = Effect.runSync(encode(LOCAL_URL));
	const fileTarget = Effect.runSync(encode(FILE_URL));
	const expectedDir = Effect.runSync(DirectoryPath.from("/repos/change.git"));
	const expectedRange = {
		previousHead: "main",
		newHead: "feature",
		type: "branch",
	};

	assert.deepEqual(
		[
			localTarget.repository(),
			localTarget.range(),
			Object.isFrozen(localTarget),
			fileTarget.repository(),
			fileTarget.range(),
		],
		[expectedDir, expectedRange, true, expectedDir, expectedRange],
	);
});

it("rejects addresses without a range, invalid refs, relative paths, HTTP URLs, and remote file URLs", () => {
	const reject = (raw: string): UnknownFormat =>
		Effect.runSync(Effect.flip(encode(TargetUrl.of(raw))));

	assert.deepEqual(
		[
			reject("/repos/change.git"),
			reject("/repos/change.git@.main..feature"),
			reject("/repos/change.git@main.."),
			reject("repos/change.git@main..feature"),
			reject("https://host.test/change.git@main..feature"),
			reject("file://remote-host/repos/change.git@main..feature"),
		],
		[
			UnknownFormat,
			UnknownFormat,
			UnknownFormat,
			UnknownFormat,
			UnknownFormat,
			UnknownFormat,
		],
	);
});

it("verifies a GitTargetUrl and packs archive bytes into a PackagedChange", () => {
	const target = Effect.runSync(encode(LOCAL_URL));
	const baseBytes = Uint8Array.from([BASE_BYTE]);
	const headBytes = Uint8Array.from([HEAD_BYTE]);
	const verified = Effect.runSync(target.verifiedBy(Effect.succeed(target)));
	const change = Effect.runSync(
		verified.toPackagedChange(
			Effect.succeed(baseBytes),
			Effect.succeed(headBytes),
		),
	);
	const snapshots = snapshotsOf(change).map((entry) => {
		const [url, base, head] = entry;
		return [url, bytesOf(base), bytesOf(head)];
	});

	assert.deepEqual(
		[verified, snapshots],
		[target, [[LOCAL_URL, baseBytes, headBytes]]],
	);
});

it("folds repo verification and archive errors into HostError", () => {
	const target = Effect.runSync(encode(LOCAL_URL));
	const okBytes = Uint8Array.from([BASE_BYTE]);
	const checkFailure = Effect.runSync(
		Effect.flip(target.verifiedBy(Effect.fail(new Error("missing repo")))),
	);
	const zipFailure = Effect.runSync(
		Effect.flip(
			target.toPackagedChange(
				Effect.fail(new Error("zip boom")),
				Effect.succeed(okBytes),
			),
		),
	);

	assert.deepEqual(
		[checkFailure, zipFailure],
		[
			HostError.fromCause(new Error("missing repo")),
			HostError.fromCause(new Error("zip boom")),
		],
	);
});

it("adopts review outcomes and folds UnknownFormat and Errors into HostError", () => {
	const review = Review.of([]);
	const adoptedOk = Effect.runSync(decode(Effect.succeed(review)));
	const adoptedUnknown = Effect.runSync(
		Effect.flip(decode(Effect.fail(UnknownFormat))),
	);
	const adoptedErr = Effect.runSync(
		Effect.flip(decode(Effect.fail(new Error("write fail")))),
	);

	assert.deepEqual(
		[adoptedOk, adoptedUnknown, adoptedErr],
		[review, HostError, HostError.fromCause(new Error("write fail"))],
	);
});
