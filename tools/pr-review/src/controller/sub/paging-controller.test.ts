import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../../domain/directory-path.ts";
import {
	HostError,
	NoPage,
	NotAcknowledged,
	NotValid,
} from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import type {
	LedgerPersistence,
	SurfacePersistence,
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
const acked = prepared.acknowledge("Failure Handling", 1);
const ledgersOf = (ledger: Ledger): LedgerPersistence => ({
	read: (): Effect.Effect<Ledger, NotValid> => Effect.succeed(ledger),
	write: (): Effect.Effect<Ledger, NotValid> => Effect.fail(NotValid),
});
const surfacesOf = (read: SurfacePersistence["read"]): SurfacePersistence => ({
	read,
	write: (): Effect.Effect<Session, HostError> => Effect.fail(HostError),
});

it("page requires acknowledgement, projects Surface pages, and propagates NoPage and NotValid", async () => {
	const steps = [Forward.create()];
	const session = Session.of(workDir, TargetUrl.of("/r@a..b"));
	const okSurface = surfacesOf(() => Effect.succeed(Surface.of([fileA])));
	const ctrl = PagingController.over(ledgersOf(acked), okSurface);
	const unacked = PagingController.over(ledgersOf(prepared), okSurface);
	const badSurface = PagingController.over(
		ledgersOf(acked),
		surfacesOf(() => Effect.fail(NotValid)),
	);
	const [ok, noPage, denied, missing] = await Promise.all([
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
			Effect.flip(unacked.page(["Failure Handling", session], steps)),
		),
		Effect.runPromise(
			Effect.flip(badSurface.page(["Failure Handling", session], steps)),
		),
	]);
	assert.deepEqual(
		[ok, noPage, denied, missing],
		[[steps, [Forward.create()], fileA], NoPage, NotAcknowledged, NotValid],
	);
});
