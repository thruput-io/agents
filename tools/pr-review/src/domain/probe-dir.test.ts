import assert from "node:assert/strict";
import { test as it } from "node:test";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import type { Definitions } from "../generated/domain/definitions.g.ts";
import type {
	Ledger,
	Principles,
	ProbesFile,
	Rationales,
	ReviewRecord,
	Rule,
	Rules,
	Verdict,
} from "../generated/domain/domain.g.ts";
import { NotAcknowledged, NotAssigned } from "./errors.ts";
import { LedgerImpl } from "./ledger.ts";
import type { Persistence } from "./persistance.ts";
import { ProbeImpl } from "./probe-dir.ts";

const rule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow [[Exception]]s.",
};
const ackSentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";
const probesFile: ProbesFile = {
	workflow: ["Common step"],
	acknowledgementRequest: "Ack",
	acknowledgementSentence: ackSentence,
	maxTimeSeconds: 300,
	probes: [
		{
			id: "Failure Handling",
			surface: "diff",
			tier: "fast",
			permissions: ["review-tool"],
			workflow: ["Diff step"],
			task: "Inspect diff",
		},
		{
			id: "Reuse",
			surface: "repo",
			tier: "reasoning",
			permissions: ["review-tool", "repo-read"],
			workflow: ["Repo step"],
			task: "Inspect repo",
		},
	],
};

const pendingReview: ReviewRecord = {
	targetUrl: "/r@a..b",
	posting: "pending",
};

const memoryPersistence = (): Persistence => {
	let readLedger = (): Promise<Ledger> => Promise.reject(new Error("missing"));
	return {
		read: (): Promise<Ledger> => readLedger(),
		write: (_filePath: URL, ledger: Ledger): Promise<Ledger> => {
			readLedger = (): Promise<Ledger> => Promise.resolve(ledger);
			return Promise.resolve(ledger);
		},
		readReview: (): Promise<ReviewRecord> => Promise.resolve(pendingReview),
		writeReview: (_path: URL, record: ReviewRecord): Promise<ReviewRecord> =>
			Promise.resolve(record),
		readRules: (): Promise<Rules> => Promise.resolve({ rules: [rule] }),
		readPrinciples: (): Promise<Principles> =>
			Promise.resolve({ principles: [] }),
		readRationales: (): Promise<Rationales> =>
			Promise.resolve({ rationales: [] }),
		readDefinitions: (): Promise<Definitions> =>
			Promise.resolve({ definitions: [] }),
		readProbes: (): Promise<ProbesFile> => Promise.resolve(probesFile),
	};
};

const sampleFile = pathToFileURL("/unit/ledger.json");

it("ProbeImpl assigns matching rules and rejects unassigned rules", async () => {
	const diffProbe = new ProbeImpl(
		["Failure Handling", "/unit"],
		sampleFile,
		memoryPersistence(),
	);
	const repoProbe = new ProbeImpl(
		["Reuse", "/unit"],
		sampleFile,
		memoryPersistence(),
	);
	const verdict: Verdict = { ruleId: rule.id, type: "clean" };

	const ok = await Effect.runPromise(
		diffProbe.assign(verdict, { rules: [rule] }),
	);
	const rejected = await Effect.runPromise(
		Effect.flip(repoProbe.assign(verdict, { rules: [rule] })),
	);
	assert.deepEqual([ok, rejected], [verdict, NotAssigned]);
});

it("ProbeImpl builds diff, repo, and fallback instructions", () => {
	const diffInstr = new ProbeImpl(
		["Failure Handling", "/unit"],
		sampleFile,
		memoryPersistence(),
	).instructions(probesFile, ["rules <probe>"]);
	const repoInstr = new ProbeImpl(
		["Reuse", "/unit"],
		sampleFile,
		memoryPersistence(),
	).instructions(probesFile, ["rules <probe>"]);
	const emptyInstr = new ProbeImpl(
		["Purpose", "/unit"],
		sampleFile,
		memoryPersistence(),
	).instructions(probesFile, ["rules <probe>"]);

	assert.deepEqual(
		[
			diffInstr.context(),
			repoInstr.onTarget(
				([id, directory, surface]) => [id, directory, surface],
				() => [],
			),
			emptyInstr.workflow(),
		],
		["Inspect diff", ["Reuse", "/unit", "repo"], []],
	);
});

it("LedgerImpl tracks acknowledgement, initialization, reporting, and verdicts", async () => {
	const ledger = new LedgerImpl(
		"Failure Handling",
		sampleFile,
		memoryPersistence(),
	);
	const verdict: Verdict = { ruleId: rule.id, type: "clean" };
	const beforeAck = await Effect.runPromise(Effect.flip(ledger.acknowledged()));
	const emptyVerdicts = await Effect.runPromise(ledger.verdicts());
	await Effect.runPromise(ledger.init());
	await Effect.runPromise(ledger.acknowledged());
	const updated = await Effect.runPromise(ledger.report(verdict));
	const loaded = await Effect.runPromise(ledger.verdicts());

	assert.deepEqual(
		[beforeAck, emptyVerdicts, updated.verdicts, loaded],
		[NotAcknowledged, [], [verdict], [verdict]],
	);
});

const MAX_TIME = 300;

it("LedgerImpl.standing computes completed count and time remaining from ackedAt", async () => {
	const ledger = new LedgerImpl(
		"Failure Handling",
		sampleFile,
		memoryPersistence(),
	);
	await Effect.runPromise(ledger.init());
	const standing = await Effect.runPromise(ledger.standing([], 1, MAX_TIME));

	assert.deepEqual(
		[
			standing.completed(),
			standing.total(),
			standing.secondsRemaining() <= MAX_TIME,
		],
		[1, 1, true],
	);
});
