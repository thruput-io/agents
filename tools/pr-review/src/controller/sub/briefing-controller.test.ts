import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotDefined, NotValid } from "../../domain/errors.ts";
import {
	governanceOf,
	failureRule as ruleA,
	testWorkDir as workDir,
} from "../../domain/governance.test-support.ts";
import type { LedgerPersistence, Rule } from "../../domain/index.ts";
import { Ledger } from "../../domain/ledger.ts";
import { Session } from "../../domain/session.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { Term } from "../../domain/term.ts";
import { BriefingController } from "./briefing-controller.ts";

const ruleB: Rule = {
	id: "Reuse before writing",
	marker: "MUST",
	group: "Reuse",
	parent: "Simplicity",
	body: "Prefer existing code.",
};
const governance = governanceOf([ruleA, ruleB]);

const controllerFor = (read: LedgerPersistence["read"]): BriefingController =>
	BriefingController.over({
		ledgers: { read, write: () => Effect.fail(NotValid) },
		governance,
		usage: ["review-tool-probe ack"],
	});

it("instructions binds probe instructions", async () => {
	const prepared = Ledger.prepared(TargetUrl.of("/r@a..b"));
	const session = Session.of(workDir, TargetUrl.of("/r@a..b"));
	const ok = await Effect.runPromise(
		controllerFor(() => Effect.succeed(prepared)).instructions([
			"Failure Handling",
			session,
		]),
	);
	assert.deepEqual(
		[ok.workflow(), ok.usage(), ok.context()],
		[["Read", "Check"], ["review-tool-probe ack"], "Inspect"],
	);
});

it("rules filters rules to the probe group", async () => {
	const prepared = Ledger.prepared(TargetUrl.of("/r@a..b"));
	const session = Session.of(workDir, TargetUrl.of("/r@a..b"));
	const assigned = await Effect.runPromise(
		controllerFor(() => Effect.succeed(prepared)).rules([
			"Failure Handling",
			session,
		]),
	);
	assert.deepEqual(assigned, [ruleA]);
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
