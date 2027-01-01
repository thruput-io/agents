import assert from "node:assert/strict";
import { EOL } from "node:os";
import { PassThrough } from "node:stream";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { GitTargetUrl } from "../../codecs/adapters/git-address.ts";
import type { Archive } from "../../domain/archive.ts";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import { Review } from "../../domain/review.ts";
import { RuleId } from "../../domain/rule-id.ts";
import { Session } from "../../domain/session.ts";
import { ValidFileAnchor, ValidLineAnchor } from "../../domain/surface.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { ThreadOperation } from "../../domain/thread-operation.ts";
import {
	Clean,
	Description,
	NotApplicable,
	Violation,
} from "../../domain/verdict.ts";
import { snapshotsOf } from "../shared/host-fetch.test-support.ts";
import { GitHost } from "./git-host.ts";

const encoder = new TextEncoder();
const repoPath = "/repos/change.git";
const url: TargetUrl = TargetUrl.of(`${repoPath}@main..feature`);
const expectedDir = Effect.runSync(DirectoryPath.from(repoPath));
const baseBytes = encoder.encode("base");
const headBytes = encoder.encode("head");

interface FakeGitClient {
	readonly zipHead: (target: GitTargetUrl) => Effect.Effect<Uint8Array, Error>;
	readonly checkRepo: (
		target: GitTargetUrl,
	) => Effect.Effect<GitTargetUrl, Error>;
	readonly zipBase: (target: GitTargetUrl) => Effect.Effect<Uint8Array, Error>;
}

const recordingClient = (asked: GitTargetUrl[]): FakeGitClient => ({
	checkRepo: (target: GitTargetUrl): Effect.Effect<GitTargetUrl, Error> => {
		asked.push(target);
		return Effect.succeed(target);
	},
	zipBase: (target: GitTargetUrl): Effect.Effect<Uint8Array, Error> => {
		asked.push(target);
		return Effect.succeed(baseBytes);
	},
	zipHead: (target: GitTargetUrl): Effect.Effect<Uint8Array, Error> => {
		asked.push(target);
		return Effect.succeed(headBytes);
	},
});

const getChange = (
	client: FakeGitClient,
	given: TargetUrl,
): Effect.Effect<PackagedChange, NotReviewable> => {
	const host = GitHost.create(client, new PassThrough());

	return host
		.canHandle(given)
		.pipe(Effect.flatMap((handled: TargetUrl) => host.getChange(handled)));
};

const bytesOf = (archive: Archive): readonly number[] =>
	archive.readBytes((bytes: Uint8Array) => [...bytes]);

it("get change checks the local repo and packs base and head zip archives without diffing", async () => {
	const asked: GitTargetUrl[] = [];
	const packaged = await Effect.runPromise(
		getChange(recordingClient(asked), url),
	);
	const projected = snapshotsOf(packaged).map((entry) => {
		const [readUrl, baseArchive, headArchive] = entry;
		return [readUrl, bytesOf(baseArchive), bytesOf(headArchive)];
	});
	const expectedRange = {
		previousHead: "main",
		newHead: "feature",
		type: "branch",
	};

	assert.deepEqual(
		[asked.map((t) => [t.repository(), t.range()]), projected],
		[
			[
				[expectedDir, expectedRange],
				[expectedDir, expectedRange],
				[expectedDir, expectedRange],
			],
			[[url, [...baseBytes], [...headBytes]]],
		],
	);
});

it("get change fails with a host error when git fails", async () => {
	const failing = {
		...recordingClient([]),
		checkRepo: (): Effect.Effect<GitTargetUrl, Error> =>
			Effect.fail(new Error("no repo")),
	};
	const failed = await Effect.runPromise(Effect.flip(getChange(failing, url)));

	assert.deepEqual(failed, HostError.fromCause(new Error("no repo")));
});

it("can handle does not ask git about an address of an unknown format", async () => {
	const asked: GitTargetUrl[] = [];
	const failed = await Effect.runPromise(
		Effect.flip(
			getChange(
				recordingClient(asked),
				TargetUrl.of("https://host.test/change"),
			),
		),
	);

	assert.deepEqual([failed, asked], [UnknownFormat, []]);
});

const sampleReview = Review.of([
	Clean.of(RuleId.of("No silent catch")),
	NotApplicable.of(RuleId.of("No retry on failure")),
	Violation.of(
		RuleId.of("Assert values"),
		ValidFileAnchor.of({ file: "src/a.ts" }),
		Description.of("file finding"),
	),
	Violation.of(
		RuleId.of("Fail fast"),
		ValidLineAnchor.of({ file: "src/b.ts", line: 7 }),
		Description.of("line finding"),
	),
]);

it("post report prints clean, notApplicable, file-anchored, and line-anchored verdicts", () => {
	const output = new PassThrough();
	const session = Session.of(
		Effect.runSync(DirectoryPath.from("/tmp/session")),
		url,
	);
	const host = GitHost.create(recordingClient([]), output);
	const returned = Effect.runSync(host.postReport(session, sampleReview));
	const printed = String(output.read());
	const expected = [
		'{"ruleId":"No silent catch","type":"clean"}',
		'{"ruleId":"No retry on failure","type":"notApplicable"}',
		'{"ruleId":"Assert values","type":"violation","anchor":{"file":"src/a.ts"},"description":"file finding"}',
		'{"ruleId":"Fail fast","type":"violation","anchor":{"file":"src/b.ts","line":7},"description":"line finding"}',
	].join(",");

	assert.deepEqual([returned, printed], [sampleReview, `[${expected}]${EOL}`]);
});

it("post report fails with a host error without printing for an unknown URL", () => {
	const output = new PassThrough();
	const host = GitHost.create(recordingClient([]), output);
	const session = Session.of(
		Effect.runSync(DirectoryPath.from("/tmp/session")),
		TargetUrl.of("https://host.test/change"),
	);
	const failed = Effect.runSync(
		Effect.flip(host.postReport(session, Review.of([]))),
	);

	assert.deepEqual([failed, output.readableLength], [HostError, 0]);
});

it("applyThreadOperation fails with HostError on local git repositories", () => {
	const host = GitHost.create(recordingClient([]), new PassThrough());
	const errors = [
		ThreadOperation.resolve("t-1"),
		ThreadOperation.reopen("t-2"),
		ThreadOperation.verifyLink("#1"),
	].map((op) => Effect.runSync(Effect.flip(host.applyThreadOperation(op))));

	assert.deepEqual(errors, [HostError, HostError, HostError]);
});
