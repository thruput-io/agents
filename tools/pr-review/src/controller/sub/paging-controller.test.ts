import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	NoPage,
	NotAcknowledged,
	type NotAssigned,
	NotValid,
} from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import type {
	PageStanding,
	Pages,
	Persistence,
	Rule,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { Instructions } from "../../domain/instructions.ts";
import {
	type Posting,
	PostingFailed,
	PostingPending,
	PostingPosted,
} from "../../domain/posting.ts";
import type { ProbeDir } from "../../domain/probe-dir.ts";
import { ProbeStanding } from "../../domain/probe-standing.ts";
import { Surface } from "../../domain/surface.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { PagingController } from "./paging-controller.ts";

type Ledger = Awaited<ReturnType<Persistence["read"]>>;

const validatedFrom = (dir: ProbeDir): ValidatedWorkdir => ({
	probe: (): ProbeDir => dir,
	review: (): Effect.Effect<readonly [TargetUrl, Posting]> =>
		Effect.succeed([TargetUrl.of("/r@a..b"), PostingPending] as const),
	saveTarget: (target: TargetUrl): Effect.Effect<TargetUrl> =>
		Effect.succeed(target),
	markPosted: (): Effect.Effect<Posting> => Effect.succeed(PostingPosted),
	markFailed: (): Effect.Effect<Posting> => Effect.succeed(PostingFailed),
});

const workdirFor = (
	ackEffect: Effect.Effect<void, NotAcknowledged>,
): (() => Workdir) => {
	const validated = validatedFrom({
		ledger: (): ReturnType<ProbeDir["ledger"]> => ({
			acknowledged: (): Effect.Effect<void, NotAcknowledged> => ackEffect,
			read: (): Effect.Effect<Ledger, NotAcknowledged> =>
				Effect.fail(NotAcknowledged),
			init: (): Effect.Effect<Ledger, NotValid> => Effect.fail(NotValid),
			report: (): Effect.Effect<Ledger, NotAcknowledged> =>
				Effect.fail(NotAcknowledged),
			verdicts: (): Effect.Effect<readonly Verdict[]> => Effect.succeed([]),
			standing: (remaining: readonly Rule[], total: number, maxTime: number) =>
				Effect.succeed(ProbeStanding.of(remaining, [0, total], maxTime)),
		}),
		assign: (verdict: Verdict): Effect.Effect<Verdict, NotAssigned> =>
			Effect.succeed(verdict),
		instructions: (): Instructions => Instructions.of([[], "", [], ""]),
		launch: () =>
			Effect.succeed({
				terminate: () => Effect.succeed("Failure Handling" as const),
			}),
	});
	return (): Workdir => ({
		ensure: (): Effect.Effect<ValidatedWorkdir> => Effect.succeed(validated),
		open: (): Effect.Effect<ValidatedWorkdir> => Effect.succeed(validated),
	});
};

const pagesReturning =
	(view: Effect.Effect<PageStanding, NoPage>): (() => Pages) =>
	(): Pages => ({
		total: (): Effect.Effect<readonly Forward[], NoPage> =>
			Effect.succeed([Forward.create()]),
		at: (): Effect.Effect<Surface, NoPage> => Effect.fail(NoPage),
		viewAt: (): Effect.Effect<PageStanding, NoPage> => view,
		onSurface: (verdict: Verdict): Effect.Effect<Verdict> =>
			Effect.succeed(verdict),
	});

it("page returns the opaque surface standing when the probe is acknowledged", async () => {
	const step = Forward.create();
	const surface = Surface.of({
		path: "src/a.ts",
		fragments: [
			{
				kind: "surface",
				side: "head",
				lines: [{ idToReportViolationOn: "src/a.ts:1", text: "const x = 1;" }],
			},
		],
	});
	const expected: PageStanding = [[step], [step], surface];
	const controller = PagingController.over(
		workdirFor(Effect.void),
		pagesReturning(Effect.succeed(expected)),
	);

	const actual = await Effect.runPromise(
		controller.page(["Failure Handling", "/work"], [step]),
	);

	assert.equal(actual, expected);
});

it("page fails with NotAcknowledged before ack and NoPage out of bounds", async () => {
	const step = Forward.create();
	const unacked = PagingController.over(
		workdirFor(Effect.fail(NotAcknowledged)),
		pagesReturning(Effect.fail(NoPage)),
	);
	const outOfRange = PagingController.over(
		workdirFor(Effect.void),
		pagesReturning(Effect.fail(NoPage)),
	);

	const first = await Effect.runPromise(
		Effect.flip(unacked.page(["Failure Handling", "/work"], [step])),
	);
	const second = await Effect.runPromise(
		Effect.flip(outOfRange.page(["Failure Handling", "/work"], [step])),
	);
	assert.deepEqual([first, second], [NotAcknowledged, NoPage]);
});
