import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { NotAcknowledged, NotDefined, NotValid } from "../../domain/errors.ts";
import { Governance } from "../../domain/governance.ts";
import type { LedgerPersistence, Rule } from "../../domain/index.ts";
import { Ledger } from "../../domain/ledger.ts";
import { ProbeCatalog } from "../../domain/probes.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { Term } from "../../domain/term.ts";
import type { ProbesFile } from "../../generated/domain/domain.g.ts";
import { BriefingController } from "./briefing-controller.ts";

const workDir = Effect.runSync(DirectoryPath.from("/work/session"));
const ruleA: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow exceptions.",
};
const ruleB: Rule = {
	id: "Reuse before writing",
	marker: "MUST",
	group: "Reuse",
	parent: "Simplicity",
	body: "Prefer existing code.",
};
const probesFile: ProbesFile = {
	workflow: ["Read"],
	acknowledgementRequest: "Ack",
	acknowledgementSentence:
		"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
	maxTimeSeconds: 300,
	probes: [
		{
			id: "Failure Handling",
			surface: "diff",
			tier: "fast",
			permissions: ["review-tool"],
			workflow: ["Check"],
			task: "Inspect",
		},
	],
};
const governance = Governance.of(
	{ rules: [ruleA, ruleB] },
	ProbeCatalog.from(probesFile),
	[ruleA, ruleB],
);

const controllerFor = (read: LedgerPersistence["read"]): BriefingController =>
	BriefingController.over({
		ledgers: { read, write: () => Effect.fail(NotValid) },
		governance,
		usage: ["review-tool-probe ack"],
	});

it("instructions binds probe instructions and rejects unreadable sessions with NotValid", async () => {
	const prepared = Ledger.prepared(TargetUrl.of("/r@a..b"));
	const [ok, missing] = await Promise.all([
		Effect.runPromise(
			controllerFor(() => Effect.succeed(prepared)).instructions([
				"Failure Handling",
				workDir,
			]),
		),
		Effect.runPromise(
			Effect.flip(
				controllerFor(() => Effect.fail(NotValid)).instructions([
					"Failure Handling",
					workDir,
				]),
			),
		),
	]);
	assert.deepEqual(
		[ok.workflow(), ok.usage(), ok.context(), missing],
		[["Read", "Check"], ["review-tool-probe ack"], "Inspect", NotValid],
	);
});

it("rules requires acknowledgement and filters rules to the probe group", async () => {
	const prepared = Ledger.prepared(TargetUrl.of("/r@a..b"));
	const acked = prepared.acknowledge("Failure Handling", 1);
	const [unackedErr, assigned] = await Promise.all([
		Effect.runPromise(
			Effect.flip(
				controllerFor(() => Effect.succeed(prepared)).rules([
					"Failure Handling",
					workDir,
				]),
			),
		),
		Effect.runPromise(
			controllerFor(() => Effect.succeed(acked)).rules([
				"Failure Handling",
				workDir,
			]),
		),
	]);
	assert.deepEqual([unackedErr, assigned], [NotAcknowledged, [ruleA]]);
});

it("define resolves corpus entries and fails with NotDefined when unknown", () => {
	const ctrl = controllerFor(() => Effect.fail(NotValid));
	assert.deepEqual(
		[
			Effect.runSync(ctrl.define(Effect.runSync(Term.from("No silent catch")))),
			Effect.runSync(
				Effect.flip(ctrl.define(Effect.runSync(Term.from("Unknown Term")))),
			),
		],
		[ruleA, NotDefined],
	);
});
