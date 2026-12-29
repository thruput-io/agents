import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { ProbesFile } from "../generated/domain/domain.g.ts";
import { DirectoryPath } from "./directory-path.ts";
import { DomainModel } from "./domain-model.ts";
import { DomainPermissions } from "./domain-permissions.ts";
import { ProbeCatalog } from "./probes.ts";

const dir = Effect.runSync(DirectoryPath.from("/work/session"));
const sampleFile: ProbesFile = {
	workflow: ["Global"],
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
			workflow: ["Diff"],
			task: "Inspect errors",
		},
		{
			id: "Reuse",
			surface: "repo",
			tier: "reasoning",
			permissions: ["review-tool", "repo-read"],
			workflow: ["Repo"],
			task: "Inspect reuse",
		},
	],
};

it("ProbeCatalog exposes maxTimeSeconds and launch targets", () => {
	const catalog = ProbeCatalog.from(sampleFile);
	assert.deepEqual(
		[catalog.maxTimeSeconds(), catalog.launchTargets()],
		[
			sampleFile.maxTimeSeconds,
			[
				[
					"Failure Handling",
					DomainPermissions.of(["review-tool"]),
					DomainModel.from("fast"),
				],
				[
					"Reuse",
					DomainPermissions.of(["review-tool", "repo-read"]),
					DomainModel.from("reasoning"),
				],
			],
		],
	);
});

it("ProbeCatalog builds bound and fallback instructions", () => {
	const catalog = ProbeCatalog.from(sampleFile);
	const bound = catalog.instructionsFor("Reuse", dir, ["rules"]);
	const missing = catalog.instructionsFor("Purpose", dir, ["rules"]);
	assert.deepEqual(
		[
			bound.workflow(),
			bound.context(),
			bound.onTarget(
				([id, path, surface]) => [id, path, surface],
				() => [],
			),
			missing.onTarget(
				() => "bound",
				() => "plain",
			),
		],
		[["Global", "Repo"], "Inspect reuse", ["Reuse", dir, "repo"], "plain"],
	);
});
