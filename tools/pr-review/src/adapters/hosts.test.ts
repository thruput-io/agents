import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Archive } from "../domain/archive.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import { HostError, Refused, UnknownFormat } from "../domain/errors.ts";
import type { NotReviewable } from "../domain/host.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { Review } from "../domain/review.ts";
import { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { Hosts } from "./hosts.ts";
import { AccessToken } from "./hosts-auth.ts";

type RoutableHost = Parameters<typeof Hosts.over>[0][number];

const url: TargetUrl = TargetUrl.of("/repos/change.git@main..feature");
const session: Session = Session.of(
	Effect.runSync(DirectoryPath.from("/tmp/session")),
	url,
);
const packaged: PackagedChange = PackagedChange.of(
	url,
	Archive.of(new Uint8Array()),
	Archive.of(new Uint8Array()),
);
const outcome: Review = Review.of([]);

const refusingFormatHost = (asked: string[], name: string): RoutableHost => ({
	canHandle: (): Effect.Effect<TargetUrl, UnknownFormat> =>
		Effect.sync(() => {
			asked.push(name);
		}).pipe(Effect.flatMap(() => Effect.fail(UnknownFormat))),
	getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.fail(UnknownFormat),
	postReport: (): Effect.Effect<Review, HostError> => Effect.fail(HostError),
});

const acceptingHost = (asked: string[], name: string): RoutableHost => ({
	canHandle: (to: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> =>
		Effect.sync(() => {
			asked.push(name);
			return to;
		}),
	getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.succeed(packaged),
	postReport: (
		_session: Session,
		given: Review,
	): Effect.Effect<Review, HostError> => Effect.succeed(given),
});

it("asks each implementing host in turn, stops at first match, and delegates getChange and postReport", () => {
	const asked: string[] = [];
	const hosts = Hosts.over([
		refusingFormatHost(asked, "first"),
		acceptingHost(asked, "second"),
		acceptingHost(asked, "third"),
	]);

	const change = Effect.runSync(hosts.getChange(url));
	const askedForGet = [...asked];
	const posted = Effect.runSync(hosts.postReport(session, outcome));

	assert.deepEqual(
		[change, askedForGet, posted],
		[packaged, ["first", "second"], outcome],
	);
});

it("propagates a domain failure from the matching host without asking later hosts", () => {
	const asked: string[] = [];
	const refused: Refused = Refused;
	const failingMatch: RoutableHost = {
		...acceptingHost(asked, "matching"),
		getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
			Effect.fail(refused),
	};
	const hosts = Hosts.over([failingMatch, acceptingHost(asked, "later")]);
	const failed = Effect.runSync(Effect.flip(hosts.getChange(url)));

	assert.deepEqual([failed, asked], [refused, ["matching"]]);
});

it("fails with UnknownFormat on getChange and HostError on postReport when no host matches", () => {
	const hosts = Hosts.over([
		refusingFormatHost([], "first"),
		refusingFormatHost([], "second"),
	]);

	assert.deepEqual(
		[
			Effect.runSync(Effect.flip(hosts.getChange(url))),
			Effect.runSync(Effect.flip(hosts.postReport(session, outcome))),
		],
		[UnknownFormat, HostError],
	);
});

it("AccessToken builds GitHub Bearer and Azure Basic RequestInit headers", () => {
	const ghAuth = new Headers(AccessToken.from("tok").forGitHub().headers);
	const ghAnon = new Headers(AccessToken.from("").forGitHub().headers);
	const adoAuth = new Headers(AccessToken.from("pat").forAzure().headers);
	const adoAnon = new Headers(AccessToken.from("").forAzure().headers);

	assert.deepEqual(
		[
			ghAuth.get("authorization"),
			ghAnon.has("authorization"),
			adoAuth.get("authorization")?.startsWith("Basic "),
			adoAnon.has("authorization"),
		],
		["Bearer tok", false, true, false],
	);
});
