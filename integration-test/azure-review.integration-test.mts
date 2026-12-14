import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { test as it } from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BIN_DIR = join(REPO_ROOT, "skills/pr-review/dist/bin");
const MAIN_BIN = join(BIN_DIR, "review-tool.mjs");
const PROBE_BIN = join(BIN_DIR, "review-tool-probe.mjs");

const ADO_ORG = "NavistarCollection";
const ADO_PROJECT = "NavistarProduction";
const ADO_REPO = "DS-DD-DataIntegration-capm-model";
const PR_ID = 64528;
const PR_URL = `https://dev.azure.com/${ADO_ORG}/${ADO_PROJECT}/_git/${ADO_REPO}/pullrequest/${PR_ID}`;
const VIOLATION_FILE = "fixtures/pr-review/src/Orders/OrderService.cs";
const ADDED_FILE = "fixtures/pr-review/src/Orders/PaymentClient.cs";
const VIOLATION_LINE = 23;
const VIOLATION_ANCHOR = `${VIOLATION_FILE}:${VIOLATION_LINE}`;
const VIOLATION_RULE = "No silent catch";
const VIOLATION_DESCRIPTION = "Swallowing Exception and returning null";
const ACK_SENTENCE =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";

const ALL_PROBES: readonly string[] = [
	"Contracts",
	"Conventions",
	"Dead Code",
	"Domain Model",
	"Failure Handling",
	"Performance",
	"Purpose",
	"Reuse",
	"Test Pyramid",
	"Tests",
	"Toolchain & Environment",
	"Types",
];

interface PageView {
	readonly page: number;
	readonly total: number;
	readonly path: string;
	readonly fragments: readonly (
		| {
				readonly kind: "surface";
				readonly side: "head";
				readonly lines: readonly { readonly idToReportViolationOn: string }[];
		  }
		| { readonly kind: "context"; readonly lines: readonly string[] }
	)[];
}

interface AzurePull {
	readonly lastMergeSourceCommit: { readonly commitId: string };
	readonly reviewers: readonly { readonly vote: number }[];
}

interface AzureThread {
	readonly isDeleted?: boolean;
	readonly threadContext?: {
		readonly filePath?: string;
		readonly rightFileStart?: { readonly line?: number };
	} | null;
	readonly comments: readonly { readonly content?: string | null }[];
}

const requirePat = (): string => {
	const pat = process.env["AZURE_DEVOPS_EXT_PAT"];
	assert.ok(pat !== undefined && pat.length > 0, "AZURE_DEVOPS_EXT_PAT must be set");
	return pat;
};

const runBin = (bin: string, args: readonly string[]) => {
	const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...args], {
		encoding: "utf8",
		env: process.env,
	});
	return { status, stdout, stderr };
};

const fetchAzure = async <T>(path: string, pat: string): Promise<T> => {
	const auth = Buffer.from(`:${pat}`).toString("base64");
	const response = await fetch(
		`https://dev.azure.com/${ADO_ORG}/${ADO_PROJECT}/_apis/git/repositories/${ADO_REPO}/${path}?api-version=7.1`,
		{
			headers: {
				accept: "application/json",
				authorization: `Basic ${auth}`,
			},
		},
	);
	assert.equal(
		response.ok,
		true,
		`Azure DevOps GET ${path} returned ${response.status}`,
	);
	return (await response.json()) as T;
};

const probeHandleFor = (name: string, sessionDir: string): string =>
	Buffer.from(`${name}\n${sessionDir}`).toString("base64url");

const collectPages = (probe: string): readonly PageView[] => {
	const first = JSON.parse(
		runBin(PROBE_BIN, ["page", probe, "1"]).stdout,
	) as PageView;
	const pages: PageView[] = [first];

	for (let num = 2; num <= first.total; num += 1) {
		pages.push(
			JSON.parse(
				runBin(PROBE_BIN, ["page", probe, String(num)]).stdout,
			) as PageView,
		);
	}

	return pages;
};

const payloadFor = (probe: string, rule: string): string => {
	if (rule === VIOLATION_RULE) {
		return JSON.stringify({
			probe,
			rule,
			anchor: VIOLATION_ANCHOR,
			description: VIOLATION_DESCRIPTION,
		});
	}

	return JSON.stringify({ probe, rule, verdict: "clean" });
};

const assertPostedOnAzure = async (
	pat: string,
	headSha: string,
): Promise<void> => {
	const [{ value: threads }, pr] = await Promise.all([
		fetchAzure<{ readonly value: readonly AzureThread[] }>(
			`pullRequests/${PR_ID}/threads`,
			pat,
		),
		fetchAzure<AzurePull>(`pullRequests/${PR_ID}`, pat),
	]);

	const summary = threads.find(
		(t) =>
			t.isDeleted !== true &&
			(t.comments[0]?.content ?? "").startsWith("**Verdict: request-changes**") &&
			(t.comments[0]?.content ?? "").includes(headSha),
	);
	assert.ok(summary !== undefined, `Expected summary thread at ${headSha}`);

	const inline = threads.find(
		(t) =>
			t.isDeleted !== true &&
			t.threadContext?.filePath === `/${VIOLATION_FILE}` &&
			t.threadContext?.rightFileStart?.line === VIOLATION_LINE &&
			(t.comments[0]?.content ?? "").includes(VIOLATION_DESCRIPTION),
	);
	assert.ok(inline !== undefined, `Expected inline thread at /${VIOLATION_ANCHOR}`);

	const rejectedVote = pr.reviewers.some((r) => r.vote === -10);
	assert.equal(rejectedVote, true, "Expected -10 (request-changes) vote on Azure PR");
};

it("tools/pr-review reviews real Azure DevOps PR #64528 end-to-end and posts inline thread and vote", async () => {
	const pat = requirePat();
	const pr = await fetchAzure<AzurePull>(`pullRequests/${PR_ID}`, pat);
	const headSha = pr.lastMergeSourceCommit.commitId;
	const parentDir = mkdtempSync(join(tmpdir(), "ado-pr-review-v2-"));
	const workdir = join(parentDir, "run-1");
	const secondWorkdir = join(parentDir, "run-2");
	mkdirSync(workdir);
	mkdirSync(secondWorkdir);

	try {
		const prep = runBin(MAIN_BIN, ["prepare", PR_URL, workdir]);
		assert.equal(
			prep.stderr.includes("not yet implemented: Agent.spawn"),
			true,
			`Unexpected prepare output: stdout=${prep.stdout} stderr=${prep.stderr}`,
		);
		const [sessionId] = readdirSync(workdir);
		assert.ok(sessionId !== undefined);
		const sessionDir = join(workdir, sessionId);

		const failureProbe = probeHandleFor("Failure Handling", sessionDir);
		const failureAck = runBin(PROBE_BIN, ["ack", failureProbe, ACK_SENTENCE]);
		assert.equal(failureAck.status, 0);

		const pages = collectPages(failureProbe);
		const paths = [...new Set(pages.map((p) => p.path))];
		assert.equal(
			paths.includes(VIOLATION_FILE) && paths.includes(ADDED_FILE),
			true,
			`Missing expected changed files in ${JSON.stringify(paths)}`,
		);
		const anchors = pages
			.flatMap((p) => p.fragments)
			.filter((f) => f.kind === "surface")
			.flatMap((f) => f.lines)
			.map((l) => l.idToReportViolationOn);
		assert.equal(anchors.includes(VIOLATION_ANCHOR), true);

		const allPayloads = ALL_PROBES.flatMap((name) => {
			const probe = probeHandleFor(name, sessionDir);
			const acked = JSON.parse(
				runBin(PROBE_BIN, ["ack", probe, ACK_SENTENCE]).stdout,
			) as { readonly remaining: readonly string[] };
			return acked.remaining.map((rule) => payloadFor(probe, rule));
		});

		for (const payload of allPayloads) {
			runBin(PROBE_BIN, ["report", payload]);
		}

		const status = JSON.parse(
			runBin(MAIN_BIN, ["status", sessionDir]).stdout,
		) as { readonly remaining: readonly string[]; readonly posting: string };
		assert.deepEqual(status, {
			session: sessionDir,
			remaining: [],
			posting: "posted",
		});

		await assertPostedOnAzure(pat, headSha);

		const repeat = runBin(MAIN_BIN, ["prepare", PR_URL, secondWorkdir]);
		assert.deepEqual(
			[repeat.status, JSON.parse(repeat.stdout)],
			[1, { failure: "alreadyReviewed" }],
		);
	} finally {
		rmSync(parentDir, { recursive: true, force: true });
	}
});
