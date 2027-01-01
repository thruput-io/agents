import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { Archive } from "../../domain/archive.ts";
import {
	HostError,
	Refused,
	TooLarge,
	UnknownFormat,
} from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import {
	type PullRequest,
	PullRequestState,
} from "../../generated/adapters/github/client.g.ts";
import { decode, encode } from "./github-address.ts";
import { HEAD_SHA, samplePullRequest } from "./github-pull.test-support.ts";

const PUBLIC_PR = 65;
const VALID_URL = TargetUrl.of(
	`https://github.com/thruput-io/agents/pull/${PUBLIC_PR}/files?w=1#diff-1`,
);
const MERGEABLE_STATE_KEY = "mergeable_state";
const CHANGED_FILES_KEY = "changed_files";
const BASE_BYTE = 10;
const HEAD_BYTE = 20;

const prWith = (overrides: Partial<PullRequest>): PullRequest => ({
	...samplePullRequest,
	...overrides,
});

const unpackSnapshots = (
	change: PackagedChange,
): readonly (readonly [TargetUrl, Uint8Array, Uint8Array])[] => {
	const collected: (readonly [TargetUrl, Uint8Array, Uint8Array])[] = [];
	change.deliverSnapshotsTo({
		acceptSnapshots: (url: TargetUrl, base: Archive, head: Archive): void => {
			collected.push([
				url,
				base.readBytes((bytes) => bytes),
				head.readBytes((bytes) => bytes),
			]);
		},
	});
	return collected;
};

it("encodes a GitHub PR URL into named path-parameter objects without trailing path/query/hash", () => {
	const target = Effect.runSync(encode(VALID_URL));
	const expectedPull = {
		owner: "thruput-io",
		repo: "agents",
		pullNumber: PUBLIC_PR,
	};

	assert.deepEqual(
		[
			target.pullRequest(),
			target.reviewTarget(),
			target.threadsQuery(),
			target.archive(HEAD_SHA),
			Object.isFrozen(target),
		],
		[
			expectedPull,
			expectedPull,
			{ owner: "thruput-io", name: "agents", number: PUBLIC_PR },
			{ owner: "thruput-io", repo: "agents", ref: HEAD_SHA },
			true,
		],
	);
});

it("rejects non-GitHub URLs, local git ranges, zero PR numbers, and non-PR paths", () => {
	const reject = (raw: string): UnknownFormat =>
		Effect.runSync(Effect.flip(encode(TargetUrl.of(raw))));

	assert.deepEqual(
		[
			reject("/repos/change.git@main..feature"),
			reject("https://github.com/thruput-io/agents/issues/65"),
			reject("https://example.com/thruput-io/agents/pull/65"),
			reject("https://github.com/thruput-io/agents/pull/0"),
			reject("not-a-url"),
		],
		[UnknownFormat, UnknownFormat, UnknownFormat, UnknownFormat, UnknownFormat],
	);
});

it("validates a reviewable pull request and decodes zipball pair into a PackagedChange", () => {
	const target = Effect.runSync(encode(VALID_URL));
	const baseBytes = new Uint8Array([BASE_BYTE]);
	const headBytes = new Uint8Array([HEAD_BYTE]);
	const validPull = Effect.runSync(
		target.reviewablePull(Effect.succeed(samplePullRequest)),
	);
	const change = Effect.runSync(
		decode(target, Effect.succeed(baseBytes), Effect.succeed(headBytes)),
	);

	assert.deepEqual(
		[validPull, unpackSnapshots(change)],
		[samplePullRequest, [[VALID_URL, baseBytes, headBytes]]],
	);
});

it("refuses closed or dirty pull requests and rejects oversized diffs", () => {
	const target = Effect.runSync(encode(VALID_URL));
	const check = (overrides: Partial<PullRequest>): NotReviewable =>
		Effect.runSync(
			Effect.flip(target.reviewablePull(Effect.succeed(prWith(overrides)))),
		);

	assert.deepEqual(
		[
			check({ state: PullRequestState.closed }),
			check({ [MERGEABLE_STATE_KEY]: "dirty" }),
			check({ [CHANGED_FILES_KEY]: 101 }),
			check({ additions: 2001 }),
			check({ additions: 2000, deletions: 2001 }),
		],
		[Refused, Refused, TooLarge, TooLarge, TooLarge],
	);
});

it("adopts upstream Errors from pull and zipball fetches into HostError", () => {
	const target = Effect.runSync(encode(VALID_URL));
	const okBytes = new Uint8Array([BASE_BYTE]);
	const fromPullError = Effect.runSync(
		Effect.flip(target.reviewablePull(Effect.fail(new Error("pull failed")))),
	);
	const fromZipError = Effect.runSync(
		Effect.flip(
			decode(
				target,
				Effect.fail(new Error("zip failed")),
				Effect.succeed(okBytes),
			),
		),
	);

	assert.deepEqual(
		[fromPullError, fromZipError],
		[
			HostError.fromCause(new Error("pull failed")),
			HostError.fromCause(new Error("zip failed")),
		],
	);
});
