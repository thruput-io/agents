import { Effect } from "effect";
import type { ProbeEntry, ProbesFile } from "../generated/domain/domain.g.ts";
import { DirectoryPath } from "./directory-path.ts";
import { Governance } from "./governance.ts";
import type { Rule } from "./index.ts";
import { ProbeCatalog } from "./probes.ts";

const testWorkDir: DirectoryPath = Effect.runSync(
	DirectoryPath.from("/work/session"),
);

const failureRule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow exceptions.",
};

const defaultProbe: ProbeEntry = {
	id: "Failure Handling",
	surface: "diff",
	tier: "fast",
	permissions: ["review-tool"],
	workflow: ["Check"],
	task: "Inspect",
};

const reasoningProbe: ProbeEntry = {
	id: "Reuse",
	surface: "repo",
	tier: "reasoning",
	permissions: ["review-tool", "repo-read"],
	workflow: ["Read repo"],
	task: "Inspect",
};

const probesFileWith = (
	probes: readonly ProbeEntry[] = [defaultProbe],
): ProbesFile => ({
	workflow: ["Read"],
	acknowledgementRequest: "Ack",
	acknowledgementSentence:
		"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
	maxTimeSeconds: 300,
	probes: [...probes],
});

const governanceOf = (
	rules: readonly Rule[],
	probes: readonly ProbeEntry[] = [defaultProbe],
): Governance =>
	Governance.of(
		{ rules: [...rules] },
		ProbeCatalog.from(probesFileWith(probes)),
		[...rules],
	);

export { defaultProbe, failureRule, governanceOf, reasoningProbe, testWorkDir };
