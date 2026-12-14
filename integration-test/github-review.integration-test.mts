import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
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
const HEAD_COMMIT = "d13b65e497109981503f5c426bd32e860f120c61";
const VIOLATION_FILE = "fixtures/pr-review/src/Orders/OrderService.cs";
const ADDED_FILE = "fixtures/pr-review/src/Orders/PaymentClient.cs";
const VIOLATION_LINE = 23;
const VIOLATION_ANCHOR = `${VIOLATION_FILE}:${VIOLATION_LINE}`;
const VIOLATION_RULE = "No silent catch";
const VIOLATION_OBSERVATION = "Swallowing Exception and returning null";

interface SurfacePage {
	readonly success: boolean;
	readonly status: string;
	readonly path?: string;
	readonly fragments?: readonly {
		readonly kind: string;
		readonly lines: readonly { readonly idToReportViolationOn?: string }[];
	}[];
}

interface InspectedProbe {
	readonly kind: "context" | "rules" | "reuse" | "dead-code";
	readonly surface: { readonly headCommit: string };
	readonly ruleset?: { readonly rules: readonly { readonly id: string }[] };
	readonly rulesets?: readonly { readonly url: string }[];
}

interface GitHubReview {
	readonly commit_id: string;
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
	const token = process.env.GH_TOKEN;
	assert.ok(token !== undefined && token.length > 0, "GH_TOKEN must be set");
	return token;
};

const runCli = (bin: string, args: readonly string[]) => {
	const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...args], {
		encoding: "utf8",
		env: process.env,
	});
	assert.ok(stdout.length > 0, `${bin} ${args.join(" ")} empty stdout: ${stderr}`);
	return { status, payload: JSON.parse(stdout) as unknown };
};

const runJson = <T>(bin: string, args: readonly string[]): T => {
	const { status, payload } = runCli(bin, args);
	assert.equal(status, 0, `${bin} ${args.join(" ")} failed: ${JSON.stringify(payload)}`);
	return payload as T;
};

const collectPages = (session: string, probe: string): readonly SurfacePage[] => {
	const pages: SurfacePage[] = [];
	for (;;) {
		const page = runJson<SurfacePage>(PROBE_BIN, ["next", session, probe]);
		assert.equal(page.success, true);
		if (page.status === "end") {
			return pages;
		}
		assert.equal(page.status, "page");
		pages.push(page);
	}
};

const ruleRowOf = (ruleId: string): Record<string, unknown> =>
	ruleId === VIOLATION_RULE
		? {
				rule: ruleId,
				examined: [VIOLATION_FILE],
				verdict: "violation",
				evidence: "Catch block returns null without rethrowing",
				violations: [
					{
						rule: ruleId,
						idToReportViolationOn: VIOLATION_ANCHOR,
						observation: VIOLATION_OBSERVATION,
					},
				],
			}
		: {
				rule: ruleId,
				examined: [VIOLATION_FILE, ADDED_FILE],
				verdict: "clean",
				evidence: `Verified ${ruleId}`,
			};

const ackAndReport = (
	session: string,
	probe: string,
	plan: {
		readonly ack: object;
		readonly rows: readonly object[];
		readonly beforeReport?: () => void;
	},
): readonly SurfacePage[] => {
	const ack = runJson<{ readonly acknowledged: boolean }>(PROBE_BIN, [
		"ack",
		session,
		probe,
		JSON.stringify(plan.ack),
	]);
	assert.equal(ack.acknowledged, true);
	const pages = collectPages(session, probe);
	plan.beforeReport?.();
	const reported = runJson<{ readonly success: boolean }>(PROBE_BIN, [
		"report",
		session,
		probe,
		JSON.stringify({ oneRowPerRuleInOrder: plan.rows }),
	]);
	assert.equal(reported.success, true);
	return pages;
};

const driveContextProbe = (session: string, probe: string, inspected: InspectedProbe) => {
	const firstRuleset = inspected.rulesets?.[0];
	assert.ok(firstRuleset !== undefined);
	return ackAndReport(session, probe, {
		ack: {
			message: `Run inspect ${probe}`,
			bookRuleRows: 3,
			observationFormat: "<observation> breaks <principle>",
		},
		beforeReport: () => {
			const rulesetPage = runJson<{ readonly text: string }>(PROBE_BIN, [
				"ruleset",
				session,
				probe,
				firstRuleset.url,
			]);
			assert.ok(rulesetPage.text.length > 0);
		},
		rows: ["R1", "R2", "R3"].map((heading) => ({
			bookRule: { ruleset: firstRuleset.url, heading },
			examined: [VIOLATION_FILE],
			verdict: "clean",
			evidence: `Verified ${heading}`,
		})),
	});
};

const driveRulebookProbe = (session: string, probe: string, inspected: InspectedProbe) => {
	const rules = inspected.ruleset?.rules;
	assert.ok(rules !== undefined && rules.length > 0);
	return ackAndReport(session, probe, {
		ack: {
			message: `Run inspect ${probe}`,
			rulesInOrder: rules.map((entry) => entry.id),
			observationFormat: "<observation> breaks <principle>",
		},
		rows: rules.map((entry) => ruleRowOf(entry.id)),
	});
};

const driveProbe = (session: string, probe: string): readonly SurfacePage[] => {
	const inspected = runJson<InspectedProbe>(PROBE_BIN, ["inspect", session, probe]);
	assert.equal(inspected.surface.headCommit, HEAD_COMMIT);
	const drivers = {
		context: driveContextProbe,
		rules: driveRulebookProbe,
		reuse: driveRulebookProbe,
		"dead-code": driveRulebookProbe,
	} as const;
	return drivers[inspected.kind](session, probe, inspected);
};

const fetchGitHub = async <T>(path: string, token: string): Promise<T> => {
	const response = await fetch(`https://api.github.com/repos/${PR_OWNER}/${PR_REPO}/${path}`, {
		headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}` },
	});
	assert.equal(response.ok, true, `GitHub GET ${path} returned ${response.status}`);
	return (await response.json()) as T;
};

const assertPostedOnGitHub = async (token: string): Promise<void> => {
	const reviews = await fetchGitHub<readonly GitHubReview[]>(`pulls/${PR_NUMBER}/reviews`, token);
	const posted = reviews.find(
		(r) =>
			r.commit_id === HEAD_COMMIT &&
			r.state === "CHANGES_REQUESTED" &&
			r.body.startsWith("**Verdict: request-changes**"),
	);
	assert.ok(posted !== undefined);
	assert.equal(posted.body.includes("<summary>Review ledger</summary>"), true);

	const comments = await fetchGitHub<readonly GitHubComment[]>(`pulls/${PR_NUMBER}/comments`, token);
	const inline = comments.find(
		(c) =>
			c.path === VIOLATION_FILE &&
			c.line === VIOLATION_LINE &&
			c.side === "RIGHT" &&
			c.body.includes(VIOLATION_OBSERVATION),
	);
	assert.ok(inline !== undefined);
};

it("review-tool reviews real GitHub PR #65 end-to-end and posts inline review", async () => {
	const token = requireToken();
	const parentDir = mkdtempSync(join(tmpdir(), "gh-pr-review-"));
	const workdir = join(parentDir, "run-1");
	const secondWorkdir = join(parentDir, "run-2");
	mkdirSync(workdir);
	mkdirSync(secondWorkdir);
	try {
		const prepared = runJson<{
			readonly success: boolean;
			readonly session: string;
			readonly pending: readonly string[];
		}>(MAIN_BIN, ["prepare", PR_URL, workdir]);
		assert.equal(prepared.success, true);
		const [firstPages] = prepared.pending.map((probe) => driveProbe(prepared.session, probe));
		assert.ok(firstPages !== undefined);
		const paths = [...new Set(firstPages.map((page) => page.path))];
		assert.equal(paths.includes(VIOLATION_FILE) && paths.includes(ADDED_FILE), true);
		const ids = firstPages
			.flatMap((p) => p.fragments ?? [])
			.filter((f) => f.kind === "surface")
			.flatMap((f) => f.lines)
			.map((l) => l.idToReportViolationOn);
		assert.equal(ids.includes(VIOLATION_ANCHOR), true);

		const dispatched = runJson<{
			readonly kind: string;
			readonly location: string;
			readonly outcome: { readonly headCommit: string; readonly verdict: string };
		}>(MAIN_BIN, ["dispatch", workdir]);
		assert.deepEqual(
			[dispatched.kind, dispatched.outcome.headCommit, dispatched.outcome.verdict],
			["submitted", HEAD_COMMIT, "request-changes"],
		);
		await assertPostedOnGitHub(token);

		const repeat = runCli(MAIN_BIN, ["prepare", PR_URL, secondWorkdir]);
		assert.deepEqual(repeat.payload, {
			success: false,
			error: {
				kind: "already-reviewed",
				headCommit: HEAD_COMMIT,
				location: dispatched.location,
			},
		});
	} finally {
		rmSync(parentDir, { recursive: true, force: true });
	}
});
