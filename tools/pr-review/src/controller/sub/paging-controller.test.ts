import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { HostError, NoPage, NotValid } from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import type {
	ChangePersistence,
	LedgerPersistence,
} from "../../domain/index.ts";
import { Ledger } from "../../domain/ledger.ts";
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
const prepared = Ledger.prepared(TargetUrl.of("/r@a..b"));
const ledgersOf = (ledger: Ledger): LedgerPersistence => ({
	read: (): Effect.Effect<Ledger, NotValid> => Effect.succeed(ledger),
	write: (): Effect.Effect<Ledger, NotValid> => Effect.fail(NotValid),
});
const surfacesOf = (read: ChangePersistence["read"]): ChangePersistence => ({
	read,
	write: (): Effect.Effect<Session, HostError> => Effect.fail(HostError),
});

it("page projects Surface pages and propagates NoPage and NotValid", async () => {
	const steps = [Forward.create()];
	const session = Session.of(workDir, TargetUrl.of("/r@a..b"));
	const okSurface = surfacesOf(() => Effect.succeed(Surface.of([fileA])));
	const ctrl = PagingController.over(ledgersOf(prepared), okSurface);
	const badSurface = PagingController.over(
		ledgersOf(prepared),
		surfacesOf(() => Effect.fail(NotValid)),
	);
	const [ok, noPage, missing] = await Promise.all([
		Effect.runPromise(ctrl.page(["Failure Handling", session], steps)),
		Effect.runPromise(
			Effect.flip(
				ctrl.page(
					["Failure Handling", session],
					[Forward.create(), Forward.create()],
				),
			),
		),
		Effect.runPromise(
			Effect.flip(badSurface.page(["Failure Handling", session], steps)),
		),
	]);
	assert.deepEqual(
		[ok, noPage, missing],
		[[steps, [Forward.create()], fileA], NoPage, NotValid],
	);
});
