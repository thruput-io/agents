import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Archive } from "../domain/archive.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import { HostError, Refused, UnknownFormat } from "../domain/errors.ts";
import type { Host, NotReviewable } from "../domain/host.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { Review } from "../domain/review.ts";
import { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { ThreadOperation } from "../domain/thread-operation.ts";
import { Hosts } from "./hosts.ts";
import { AccessToken } from "./hosts-auth.ts";

interface RoutableHost extends Host {
	readonly canHandle: (
		url: TargetUrl,
	) => Effect.Effect<TargetUrl, UnknownFormat>;
}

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
	applyThreadOperation: (): Effect.Effect<ThreadOperation, HostError> =>
		Effect.fail(HostError),
});

const acceptingHost = (
	asked: string[],
	name: string,
	applied: ThreadOperation[],
): RoutableHost => ({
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
	applyThreadOperation: (
		operation: ThreadOperation,
	): Effect.Effect<ThreadOperation, HostError> =>
		Effect.sync(() => {
			applied.push(operation);
			return operation;
		}),
});

it("asks each implementing host in turn, stops at first match, and delegates all operations", () => {
	const asked: string[] = [];
	const applied: ThreadOperation[] = [];
	const op = ThreadOperation.resolve("t-1");
	const hosts = Hosts.of(refusingFormatHost(asked, "first"))
		.or(acceptingHost(asked, "second", applied))
		.or(acceptingHost(asked, "third", applied));

	const change = Effect.runSync(hosts.getChange(url));
	const askedForGet = [...asked];
	const posted = Effect.runSync(hosts.postReport(session, outcome));
	const appliedOp = Effect.runSync(hosts.applyThreadOperation(op, session));

	assert.deepEqual(
		[change, askedForGet, posted, appliedOp, applied],
		[packaged, ["first", "second"], outcome, op, [op]],
	);
});

it("propagates a domain failure from the matching host without asking later hosts", () => {
	const asked: string[] = [];
	const refused: Refused = Refused;
	const failingMatch: RoutableHost = {
		...acceptingHost(asked, "matching", []),
		getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
			Effect.fail(refused),
		applyThreadOperation: (): Effect.Effect<ThreadOperation, HostError> =>
			Effect.fail(HostError),
	};
	const hosts = Hosts.of(failingMatch).or(acceptingHost(asked, "later", []));
	const failedGet = Effect.runSync(Effect.flip(hosts.getChange(url)));
	const failedOp = Effect.runSync(
		Effect.flip(
			hosts.applyThreadOperation(ThreadOperation.resolve("t-1"), session),
		),
	);

	assert.deepEqual(
		[failedGet, failedOp, asked],
		[refused, HostError, ["matching", "matching"]],
	);
});

it("fails with UnknownFormat on getChange and applyThreadOperation and HostError on postReport when unmatched", () => {
	const hosts = Hosts.of(refusingFormatHost([], "first")).or(
		refusingFormatHost([], "second"),
	);

	assert.deepEqual(
		[
			Effect.runSync(Effect.flip(hosts.getChange(url))),
			Effect.runSync(Effect.flip(hosts.postReport(session, outcome))),
			Effect.runSync(
				Effect.flip(
					hosts.applyThreadOperation(ThreadOperation.resolve("t-1"), session),
				),
			),
		],
		[UnknownFormat, HostError, UnknownFormat],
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
