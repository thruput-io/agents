import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { HostError, NotValid, UnknownFormat } from "../../domain/errors.ts";
import { Governance } from "../../domain/governance.ts";
import type {
	Host,
	LedgerPersistence,
	Rule,
	SurfacePersistence,
} from "../../domain/index.ts";
import { Ledger } from "../../domain/ledger.ts";
import { Posting } from "../../domain/posting.ts";
import { ProbeCatalog } from "../../domain/probes.ts";
import { Session } from "../../domain/session.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { MainController } from "./main-controller.ts";

const sessionDir = Effect.runSync(DirectoryPath.from("/work/session-1"));
const sampleRule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow exceptions.",
};
const governance = Governance.of(
	{ rules: [sampleRule] },
	ProbeCatalog.from({
		workflow: [],
		acknowledgementRequest: "",
		acknowledgementSentence:
			"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
		maxTimeSeconds: 300,
		probes: [],
	}),
	[sampleRule],
);
const unusedHost: Host = {
	getChange: () => Effect.fail(UnknownFormat),
	postReport: () => Effect.fail(HostError),
};
const unusedSurfaces: SurfacePersistence = {
	read: () => Effect.fail(NotValid),
	write: () => Effect.fail(HostError),
};
const statusCtrl = (read: LedgerPersistence["read"]): MainController =>
	MainController.over({
		host: unusedHost,
		surfaces: unusedSurfaces,
		ledgers: { read, write: () => Effect.fail(NotValid) },
		governance,
		reconciler: { reconcile: () => Effect.void },
	});

it("status reports unjudged rules, posting state, and fails with NotValid when unreadable", async () => {
	const pendingLedger = Ledger.prepared(TargetUrl.of("/repo@a..b"));
	const doneLedger = Effect.runSync(
		pendingLedger
			.acknowledge("Failure Handling", 1)
			.report(
				"Failure Handling",
				{ ruleId: sampleRule.id, type: "clean" },
				{ rules: [sampleRule] },
			),
	).posted();
	const session = Session.of(sessionDir, TargetUrl.of("/repo@a..b"));
	const [pending, done, missing] = await Promise.all([
		Effect.runPromise(
			statusCtrl(() => Effect.succeed(pendingLedger)).status(session),
		),
		Effect.runPromise(
			statusCtrl(() => Effect.succeed(doneLedger)).status(session),
		),
		Effect.runPromise(
			Effect.flip(statusCtrl(() => Effect.fail(NotValid)).status(session)),
		),
	]);
	assert.deepEqual(
		[pending, done, missing],
		[
			[sessionDir, [sampleRule], Posting.from("pending")],
			[sessionDir, [], Posting.from("posted")],
			NotValid,
		],
	);
});
