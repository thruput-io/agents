import { mock } from "node:test";
import { Effect } from "effect";
import type { Archive } from "../../domain/archive.ts";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import type { Host } from "../../domain/host.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import { Review } from "../../domain/review.ts";
import { RuleId } from "../../domain/rule-id.ts";
import { Session } from "../../domain/session.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { ThreadOperation } from "../../domain/thread-operation.ts";
import { Clean } from "../../domain/verdict.ts";

const HTTP_OK = 200;
const HTTP_ERROR = 500;

const jsonResponse = (body: object, status = HTTP_OK): Response =>
	Response.json(body, { status });

const nextResponse = (responses: Response[]): Promise<Response> => {
	const next = responses.shift();
	if (next === undefined) {
		return Promise.resolve(new Response(undefined, { status: HTTP_ERROR }));
	}
	return Promise.resolve(next);
};

const snapshotsOf = (
	change: PackagedChange,
): readonly (readonly [TargetUrl, Archive, Archive])[] => {
	const out: (readonly [TargetUrl, Archive, Archive])[] = [];
	change.deliverSnapshotsTo({
		acceptSnapshots: (u: TargetUrl, base: Archive, head: Archive): void => {
			out.push([u, base, head]);
		},
	});
	return out;
};

type HostThreadErrors = readonly [
	HostError | UnknownFormat,
	HostError | UnknownFormat,
];

const checkThreadErrors = (host: Host, session: Session): HostThreadErrors => {
	const resolveOp = ThreadOperation.resolve("t-1");
	const foreignSession = Session.of(
		session.directory(),
		TargetUrl.of("https://foreign.example/pull/1"),
	);
	return [
		Effect.runSync(Effect.flip(host.applyThreadOperation(resolveOp, session))),
		Effect.runSync(
			Effect.flip(host.applyThreadOperation(resolveOp, foreignSession)),
		),
	];
};

const runHostFlow = async (
	host: Host & {
		readonly canHandle: (
			url: TargetUrl,
		) => Effect.Effect<TargetUrl, UnknownFormat>;
	},
	[url, sessionPath]: readonly [TargetUrl, string],
	responses: Response[],
): Promise<
	readonly [
		readonly [TargetUrl, readonly TargetUrl[], Review, HostThreadErrors],
		readonly [TargetUrl, readonly TargetUrl[], Review, HostThreadErrors],
	]
> => {
	const mocked = mock.method(
		globalThis,
		"fetch",
		(): Promise<Response> => nextResponse(responses),
	);
	const handled = await Effect.runPromise(host.canHandle(url));
	const change = await Effect.runPromise(host.getChange(handled));
	const session = Session.of(
		Effect.runSync(DirectoryPath.from(sessionPath)),
		url,
	);
	const review = Review.of([Clean.of(RuleId.of("No silent catch"))]);
	const posted = await Effect.runPromise(host.postReport(session, review));
	const opErr = checkThreadErrors(host, session);
	mocked.mock.restore();
	return [
		[handled, snapshotsOf(change).map(([u]) => u), posted, opErr],
		[url, [url], review, [HostError, UnknownFormat]],
	];
};

export { HTTP_OK, jsonResponse, runHostFlow, snapshotsOf };
