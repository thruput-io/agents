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

const PR_OWNER = "thruput-io";
const PR_REPO = "agents";
const PR_NUMBER = 65;
const PR_URL = `https://github.com/${PR_OWNER}/${PR_REPO}/pull/${PR_NUMBER}`;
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

interface GitHubPull {
	readonly head: { readonly sha: string };
}

interface GitHubReview {
	readonly commit_id: string | null;
	readonly state: string;
	readonly body: string;
}

interface GitHubComment {
	readonly path: string;
	readonly line: number | null;
	readonly side: string;
	readonly body: string;
}

const requireToken = (): string => {
	const token = process.env["GH_TOKEN"];
	assert.ok(token !== undefined && token.length > 0, "GH_TOKEN must be set");
	return token;
};

const runBin = (bin: string, args: readonly string[]) => {
	const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...args], {
		encoding: "utf8",
		env: process.env,
	});
	return { status, stdout, stderr };
};

const fetchGitHub = async <T>(path: string, token: string): Promise<T> => {
	const response = await fetch(
		`https://api.github.com/repos/${PR_OWNER}/${PR_REPO}/${path}`,
		{
			headers: {
				accept: "application/vnd.github+json",
				authorization: `Bearer ${token}`,
			},
		},
	);
	assert.equal(
		response.ok,
		true,
		`GitHub GET ${path} returned ${response.status}`,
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

const assertPostedOnGitHub = async (
	token: string,
	headSha: string,
): Promise<void> => {
	const reviews = await fetchGitHub<readonly GitHubReview[]>(
		`pulls/${PR_NUMBER}/reviews`,
		token,
	);
	const posted = reviews.find(
		(r) =>
			r.commit_id === headSha &&
			r.state === "CHANGES_REQUESTED" &&
			r.body.startsWith("**Verdict: request-changes**"),
	);
	assert.ok(posted !== undefined, `Expected CHANGES_REQUESTED review at ${headSha}`);

	const comments = await fetchGitHub<readonly GitHubComment[]>(
		`pulls/${PR_NUMBER}/comments`,
		token,
	);
	const inline = comments.find(
		(c) =>
			c.path === VIOLATION_FILE &&
			c.line === VIOLATION_LINE &&
			c.side === "RIGHT" &&
			c.body.includes(VIOLATION_DESCRIPTION),
	);
	assert.ok(inline !== undefined, `Expected inline comment at ${VIOLATION_ANCHOR}`);
};

it("tools/pr-review reviews real GitHub PR #65 end-to-end and posts inline review", async () => {
	const token = requireToken();
	const pr = await fetchGitHub<GitHubPull>(`pulls/${PR_NUMBER}`, token);
	const headSha = pr.head.sha;
	const parentDir = mkdtempSync(join(tmpdir(), "gh-pr-review-v2-"));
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

		await assertPostedOnGitHub(token, headSha);

		const repeat = runBin(MAIN_BIN, ["prepare", PR_URL, secondWorkdir]);
		assert.deepEqual(
			[repeat.status, JSON.parse(repeat.stdout)],
			[1, { failure: "alreadyReviewed" }],
		);
	} finally {
		rmSync(parentDir, { recursive: true, force: true });
	}
});
