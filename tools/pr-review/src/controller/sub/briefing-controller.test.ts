import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	NotAcknowledged,
	type NotAssigned,
	NotDefined,
} from "../../domain/errors.ts";
import type {
	Persistence,
	ProbesFile,
	Rule,
	Rules,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { Instructions } from "../../domain/instructions.ts";
import type { ProbeDir } from "../../domain/probe-dir.ts";
import { ProbeStanding } from "../../domain/probe-standing.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { Term } from "../../domain/term.ts";
import { BriefingController } from "./briefing-controller.ts";

type Ledger = Awaited<ReturnType<Persistence["read"]>>;
type ReviewRecord = Awaited<ReturnType<Persistence["readReview"]>>;
type Principles = Awaited<ReturnType<Persistence["readPrinciples"]>>;
type Rationales = Awaited<ReturnType<Persistence["readRationales"]>>;
type Definitions = Awaited<ReturnType<Persistence["readDefinitions"]>>;

const rule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow exceptions.",
};

const otherRule: Rule = {
	id: "Stated purpose",
	marker: "MUST",
	group: "Purpose",
	parent: "YAGNI",
	body: "State purpose.",
};

const probesFile: ProbesFile = {
	workflow: ["Step 1"],
	acknowledgementRequest: "Ack",
	acknowledgementSentence:
		"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
	maxTimeSeconds: 300,
	graceSeconds: 30,
	ackTimeoutSeconds: 45,
	maxRetries: 2,
	probes: [
		{
			id: "Failure Handling",
			surface: "diff",
			tier: "fast",
			permissions: ["review-tool"],
			workflow: ["Step 2"],
			task: "Check errors",
		},
	],
};

const emptyLedger: Ledger = { ruleGroup: "Failure Handling", verdicts: [] };
const pendingReview: ReviewRecord = { targetUrl: "/r@a..b" };

const persistence = (): Persistence => ({
	read: (): Promise<Ledger> => Promise.resolve(emptyLedger),
	write: (_path: URL, ledger: Ledger): Promise<Ledger> =>
		Promise.resolve(ledger),
	readReview: (): Promise<ReviewRecord> => Promise.resolve(pendingReview),
	writeReview: (_path: URL, record: ReviewRecord): Promise<ReviewRecord> =>
		Promise.resolve(record),
	readRules: (): Promise<Rules> =>
		Promise.resolve({ rules: [rule, otherRule] }),
	readPrinciples: (): Promise<Principles> =>
		Promise.resolve({
			principles: [
				{ id: "Fail fast", parent: "Crash", body: "Fail immediately." },
			],
		}),
	readRationales: (): Promise<Rationales> =>
		Promise.resolve({
			rationales: [{ id: "Crash", parent: "Shift Left", body: "Crash early." }],
		}),
	readDefinitions: (): Promise<Definitions> =>
		Promise.resolve({
			definitions: [
				{ id: "Primitive", specification: "A built-in scalar type." },
			],
		}),
	readProbes: (): Promise<ProbesFile> => Promise.resolve(probesFile),
});

const workdirFor = (
	ackEffect: Effect.Effect<void, NotAcknowledged>,
	told: Instructions,
): (() => Workdir) => {
	const probeDir: ProbeDir = {
		ledger: (): ReturnType<ProbeDir["ledger"]> => ({
			acknowledged: (): Effect.Effect<void, NotAcknowledged> => ackEffect,
			read: (): Effect.Effect<Ledger, NotAcknowledged> =>
				Effect.fail(NotAcknowledged),
			init: (): Effect.Effect<Ledger, NotAcknowledged> =>
				Effect.fail(NotAcknowledged),
			report: (): Effect.Effect<Ledger, NotAcknowledged> =>
				Effect.fail(NotAcknowledged),
			verdicts: (): Effect.Effect<readonly Verdict[]> => Effect.succeed([]),
			standing: (remaining: readonly Rule[], total: number, maxTime: number) =>
				Effect.succeed(ProbeStanding.of(remaining, [0, total], maxTime)),
		}),
		assign: (verdict: Verdict): Effect.Effect<Verdict, NotAssigned> =>
			Effect.succeed(verdict),
		instructions: (): Instructions => told,
		launch: () =>
			Effect.succeed({
				terminate: () => Effect.succeed("Failure Handling" as const),
			}),
	};
	const validated: ValidatedWorkdir = {
		probe: (): ProbeDir => probeDir,
		target: (): Effect.Effect<TargetUrl> =>
			Effect.succeed(TargetUrl.of("/r@a..b")),
		saveTarget: (target: TargetUrl): Effect.Effect<TargetUrl> =>
			Effect.succeed(target),
	};
	return (): Workdir => ({
		ensure: (): Effect.Effect<ValidatedWorkdir> => Effect.succeed(validated),
	});
};

it("instructions returns probe instructions built from probes and usage", async () => {
	const expected = Instructions.of([
		["Step 1", "Step 2"],
		"Check errors",
		["rules <probe>"],
		"Ack",
	]);
	const controller = BriefingController.over(
		workdirFor(Effect.void, expected),
		persistence(),
		["rules <probe>"],
	);

	const actual = await Effect.runPromise(
		controller.instructions(["Failure Handling", "/work"]),
	);
	assert.equal(actual, expected);
});

it("rules returns probe rules when acknowledged and fails before ack", async () => {
	const told = Instructions.of([[], "", [], ""]);
	const acked = BriefingController.over(
		workdirFor(Effect.void, told),
		persistence(),
		[],
	);
	const unacked = BriefingController.over(
		workdirFor(Effect.fail(NotAcknowledged), told),
		persistence(),
		[],
	);

	const allowed = await Effect.runPromise(
		acked.rules(["Failure Handling", "/work"]),
	);
	const blocked = await Effect.runPromise(
		Effect.flip(unacked.rules(["Failure Handling", "/work"])),
	);
	assert.deepEqual([allowed, blocked], [[rule], NotAcknowledged]);
});

it("define resolves rules, principles, rationales, and definitions", async () => {
	const controller = BriefingController.over(
		workdirFor(Effect.void, Instructions.of([[], "", [], ""])),
		persistence(),
		[],
	);
	const resolved = await Promise.all(
		["no-silent-catch", "fail-fast", "crash", "primitive"].map((slug: string) =>
			Effect.runPromise(controller.define(Term.of(Symbol.for(slug)))),
		),
	);
	const missing = await Effect.runPromise(
		Effect.flip(controller.define(Term.of(Symbol.for("unknown-term")))),
	);

	assert.deepEqual(
		[resolved.map((entry) => entry.id), missing],
		[["No silent catch", "Fail fast", "Crash", "Primitive"], NotDefined],
	);
});
