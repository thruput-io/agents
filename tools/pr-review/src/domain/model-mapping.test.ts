import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import type { Definitions } from "../generated/domain/definitions.g.ts";
import type {
	Ledger,
	Principles,
	ProbeEntry,
	ProbeId,
	ProbesFile,
	Rationales,
	ReviewRecord,
	Rules,
} from "../generated/domain/domain.g.ts";
import type { AgentsFactory, SubAgent } from "./agent.ts";
import { DomainModel } from "./domain-model.ts";
import { DomainPermissions } from "./domain-permissions.ts";
import { NotStarted } from "./errors.ts";
import { ModelMapping } from "./model-mapping.ts";
import { PermissionMapping } from "./permission-mapping.ts";
import type { Persistence } from "./persistance.ts";
import { ProbeImpl } from "./probe-dir.ts";
import { SpawnTemplate } from "./spawn-template.ts";

const entryOf = (
	id: ProbeId,
	tier: ProbeEntry["tier"],
	permissions: ProbeEntry["permissions"],
): ProbeEntry => ({
	id,
	surface: "diff",
	tier,
	permissions,
	workflow: ["Read"],
	task: "Check",
});

const spawn = SpawnTemplate.of(
	["agent", ["--model", "<model>", "<permission>"], {}],
	ModelMapping.of("sonnet", "opus"),
	PermissionMapping.of({
		reviewTool: ["--tool", "probe"],
		repoRead: ["--tool", "repo"],
		web: ["--tool", "web"],
	}),
);

const probesFile: ProbesFile = {
	workflow: [],
	acknowledgementRequest: "Ack",
	acknowledgementSentence:
		"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
	maxTimeSeconds: 300,
	graceSeconds: 30,
	ackTimeoutSeconds: 45,
	maxRetries: 2,
	probes: [
		entryOf("Contracts", "fast", ["review-tool"]),
		entryOf("Purpose", "reasoning", ["review-tool", "repo-read", "web"]),
	],
};

const emptyLedger: Ledger = { ruleGroup: "Contracts", verdicts: [] };
const emptyReview: ReviewRecord = { targetUrl: "/r@a..b" };

const stubPersistence = (): Persistence => ({
	read: (): Promise<Ledger> => Promise.resolve(emptyLedger),
	write: (_p: URL, ledger: Ledger): Promise<Ledger> => Promise.resolve(ledger),
	readReview: (): Promise<ReviewRecord> => Promise.resolve(emptyReview),
	writeReview: (_p: URL, record: ReviewRecord): Promise<ReviewRecord> =>
		Promise.resolve(record),
	readRules: (): Promise<Rules> => Promise.resolve({ rules: [] }),
	readPrinciples: (): Promise<Principles> =>
		Promise.resolve({ principles: [] }),
	readRationales: (): Promise<Rationales> =>
		Promise.resolve({ rationales: [] }),
	readDefinitions: (): Promise<Definitions> =>
		Promise.resolve({ definitions: [] }),
	readProbes: (): Promise<ProbesFile> => Promise.resolve(probesFile),
});

const recordingFactory = (calls: string[]): AgentsFactory => ({
	spawn: (
		probe: ProbeId,
		permissions: DomainPermissions,
		model: DomainModel,
	): Effect.Effect<SubAgent> =>
		Effect.sync((): SubAgent => {
			calls.push(
				`${probe}:${spawn.modelFor(model)}:${permissions.all().join(",")}`,
			);
			return { terminate: (): Effect.Effect<ProbeId> => Effect.succeed(probe) };
		}),
});

it("SpawnTemplate resolves closed DomainModel and DomainPermissions mappings", () => {
	assert.deepEqual(
		[
			spawn.modelFor(DomainModel.from("fast")),
			spawn.modelFor(DomainModel.from("reasoning")),
			spawn.permissionsFor(
				DomainPermissions.of(["review-tool", "repo-read", "web"]),
			),
		],
		["sonnet", "opus", ["--tool", "probe", "--tool", "repo", "--tool", "web"]],
	);
});

const launchProbe = (
	dir: string,
	probe: ProbeId,
	agents: AgentsFactory,
): Effect.Effect<SubAgent, NotStarted> =>
	new ProbeImpl(
		[probe, dir],
		pathToFileURL(join(dir, "ledger.json")),
		stubPersistence(),
	).launch(probesFile, agents);

it("ProbeImpl.launch calls agents.spawn with DomainPermissions and DomainModel", async () => {
	const dir = mkdtempSync(join(tmpdir(), "unit-launch-"));
	const calls: string[] = [];
	const agents = recordingFactory(calls);
	const fastSub = await Effect.runPromise(
		launchProbe(dir, "Contracts", agents),
	);
	const reasonSub = await Effect.runPromise(
		launchProbe(dir, "Purpose", agents),
	);
	const missing = await Effect.runPromise(
		Effect.flip(launchProbe(dir, "Reuse", agents)),
	);

	assert.deepEqual(
		[
			Effect.runSync(fastSub.terminate()),
			Effect.runSync(reasonSub.terminate()),
			missing,
			calls,
		],
		[
			"Contracts",
			"Purpose",
			NotStarted,
			[
				"Contracts:sonnet:review-tool",
				"Purpose:opus:review-tool,repo-read,web",
			],
		],
	);
});
