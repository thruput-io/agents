import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { HostError, NotValid, UnknownFormat } from "../../domain/errors.ts";
import { Governance } from "../../domain/governance.ts";
import type {
	ChangePersistence,
	ContextPersistence,
	Host,
	LedgerPersistence,
	Rule,
	ThreadPersistence,
} from "../../domain/index.ts";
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
	applyThreadOperation: () => Effect.fail(HostError),
};
const unusedSurfaces: ChangePersistence = {
	read: () => Effect.fail(NotValid),
	write: () => Effect.fail(HostError),
};
const unusedContexts: ContextPersistence = {
	read: () => Effect.fail(NotValid),
	write: () => Effect.fail(NotValid),
};
const unusedThreads: ThreadPersistence = {
	read: () => Effect.fail(NotValid),
	write: () => Effect.fail(NotValid),
};
const statusCtrl = (readAll: LedgerPersistence["readAll"]): MainController =>
	MainController.over({
		host: unusedHost,
		changes: unusedSurfaces,
		contexts: unusedContexts,
		threads: unusedThreads,
		ledgers: {
			readProbe: () => Effect.fail(NotValid),
			writeProbe: () => Effect.fail(NotValid),
			readAll,
			readReview: () => Effect.fail(NotValid),
		},
		governance,
		reconciler: { reconcile: () => Effect.void },
	});

it("status reports unjudged rules and fails with NotValid when unreadable", async () => {
	const session = Session.of(sessionDir, TargetUrl.of("/repo@a..b"));
	const [pending, done, missing] = await Promise.all([
		Effect.runPromise(
			statusCtrl(() => Effect.succeed([sampleRule])).status(session),
		),
		Effect.runPromise(statusCtrl(() => Effect.succeed([])).status(session)),
		Effect.runPromise(
			Effect.flip(statusCtrl(() => Effect.fail(NotValid)).status(session)),
		),
	]);
	assert.deepEqual(
		[pending, done, missing],
		[[sessionDir, [sampleRule]], [sessionDir, []], NotValid],
	);
});
