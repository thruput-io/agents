import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Archive } from "../domain/archive.ts";
import type { Host, NotReviewable } from "../domain/host.ts";
import { HostError } from "../domain/host-error.ts";
import type { PackagedChange } from "../domain/packaged-change.ts";
import { Outcome } from "../domain/posting.ts";
import { Refused } from "../domain/refused.ts";
import { urlAt } from "../domain/sample.test-support.ts";
import type { TargetUrl } from "../domain/target-url.ts";
import { UnknownFormat } from "../domain/unknown-format.ts";
import { Hosts } from "./hosts.ts";

const url: TargetUrl = urlAt("/repos/change.git@main..feature");
const emptyZip: Archive = Archive.of(new Uint8Array());
const packaged: PackagedChange = {
	readArchives: () => Effect.succeed([url, emptyZip, emptyZip]),
};
const outcome: Outcome = Outcome.of([]);

const refusingFormatHost = (asked: string[], name: string): Host => ({
	canHandle: (): Effect.Effect<TargetUrl, UnknownFormat> =>
		Effect.sync(() => {
			asked.push(name);
		}).pipe(Effect.flatMap(() => Effect.fail(UnknownFormat.create()))),
	getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.fail(UnknownFormat.create()),
	postReport: (): Effect.Effect<Outcome, HostError> =>
		Effect.fail(HostError.create()),
});

const acceptingHost = (asked: string[], name: string): Host => ({
	canHandle: (to: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> =>
		Effect.sync(() => {
			asked.push(name);
			return to;
		}),
	getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.succeed(packaged),
	postReport: (
		_to: TargetUrl,
		given: Outcome,
	): Effect.Effect<Outcome, HostError> => Effect.succeed(given),
});

it("asks each implementing host in turn and stops at the first one that handles the URL", () => {
	const asked: string[] = [];
	const hosts = Hosts.over([
		refusingFormatHost(asked, "first"),
		acceptingHost(asked, "second"),
		acceptingHost(asked, "third"),
	]);

	assert.deepEqual(
		[Effect.runSync(hosts.canHandle(url)), asked],
		[url, ["first", "second"]],
	);
});

it("delegates getChange and postReport to the matching host", () => {
	const asked: string[] = [];
	const hosts = Hosts.over([
		refusingFormatHost(asked, "first"),
		acceptingHost(asked, "second"),
	]);

	assert.deepEqual(
		[
			Effect.runSync(hosts.getChange(url)),
			Effect.runSync(hosts.postReport(url, outcome)),
		],
		[packaged, outcome],
	);
});

it("propagates a domain failure from the matching host without asking later hosts", () => {
	const asked: string[] = [];
	const refused: Refused = Refused.create();
	const failingMatch: Host = {
		...acceptingHost(asked, "matching"),
		getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
			Effect.fail(refused),
	};
	const hosts = Hosts.over([failingMatch, acceptingHost(asked, "later")]);
	const failed = Effect.runSync(Effect.flip(hosts.getChange(url)));

	assert.deepEqual([failed, asked], [refused, ["matching"]]);
});

it("fails with UnknownFormat on canHandle/getChange and HostError on postReport when no host matches", () => {
	const hosts = Hosts.over([
		refusingFormatHost([], "first"),
		refusingFormatHost([], "second"),
	]);

	assert.deepEqual(
		[
			Effect.runSync(Effect.flip(hosts.canHandle(url))) instanceof
				UnknownFormat,
			Effect.runSync(Effect.flip(hosts.getChange(url))) instanceof
				UnknownFormat,
			Effect.runSync(Effect.flip(hosts.postReport(url, outcome))) instanceof
				HostError,
		],
		[true, true, true],
	);
});
