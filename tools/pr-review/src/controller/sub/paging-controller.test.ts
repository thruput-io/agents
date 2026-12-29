import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { HostError, NoPage, NotValid } from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import type { ChangePersistence } from "../../domain/index.ts";
import { Session } from "../../domain/session.ts";
import { Surface } from "../../domain/surface.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type { SurfaceFile } from "../../generated/domain/domain.g.ts";
import { PagingController } from "./paging-controller.ts";

const workDir = Effect.runSync(DirectoryPath.from("/work/session"));
const fileA: SurfaceFile = {
	path: "src/a.ts",
	fragments: [
		{
			kind: "surface",
			side: "head",
			lines: [{ idToReportViolationOn: "src/a.ts:1", text: "x" }],
		},
	],
};
const surfacesOf = (read: ChangePersistence["read"]): ChangePersistence => ({
	read,
	write: (): Effect.Effect<Session, HostError> => Effect.fail(HostError),
});

it("page projects Surface pages and propagates NoPage and NotValid", async () => {
	const steps = [Forward.create()];
	const session = Session.of(workDir, TargetUrl.of("/r@a..b"));
	const okSurface = surfacesOf(() => Effect.succeed(Surface.of([fileA])));
	const ctrl = PagingController.over(okSurface);
	const badSurface = PagingController.over(
		surfacesOf(() => Effect.fail(NotValid)),
	);
	const [ok, noPage, missing] = await Promise.all([
		Effect.runPromise(ctrl.page(session, steps)),
		Effect.runPromise(
			Effect.flip(ctrl.page(session, [Forward.create(), Forward.create()])),
		),
		Effect.runPromise(Effect.flip(badSurface.page(session, steps))),
	]);
	assert.deepEqual(
		[ok, noPage, missing],
		[[steps, [Forward.create()], fileA], NoPage, NotValid],
	);
});
