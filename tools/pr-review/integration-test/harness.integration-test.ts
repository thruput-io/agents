import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { z } from "zod";

interface Ran {
	readonly exitCode: number | null;
	readonly printed: string;
	readonly complained: string;
}

interface PreparedSession {
	readonly sessionId: string;
	readonly sessionDir: string;
	readonly sessionToken: string;
}

const FailureOutput = z.object({ failure: z.string() });
const PreparedOutput = z.object({
	session: z.string(),
	checkout: z.string(),
	changedFiles: z.array(z.string()),
	threads: z.array(z.object({ id: z.string(), status: z.string() })),
});
const RemainingOutput = z.object({
	remaining: z.array(z.string()),
	status: z.string().regex(/^\d+\/\d+ verdicts, time left : \d+ seconds$/u),
});

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const mainBin = join(root, "skills/pr-review/dist/bin/review-tool.mjs");
const probeBin = join(root, "skills/pr-review/dist/bin/review-tool-probe.mjs");
const fixtureRoot = join(root, "build/pr-review-fixture/served");
const served = `${join(fixtureRoot, "first-review.git")}@main..first-review`;
const ackSentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";

const EXECUTABLE_MODE = 0o755;

const stubAgentBin = (): string => {
	const dir = mkdtempSync(join(tmpdir(), "integration-stub-agent-"));
	const bin = join(dir, "stub-agent");
	writeFileSync(bin, "#!/bin/sh\ncat >/dev/null\n", "utf8");
	chmodSync(bin, EXECUTABLE_MODE);
	return bin;
};

const preparePayload = (url: string, workdir: string): string =>
	JSON.stringify({ url, workdir });

const dispatchPayload = (
	session: string,
	contextFiles: readonly string[],
	bin: string,
): string =>
	JSON.stringify({
		session,
		contextFiles,
		spawn: {
			template: [bin, "<model>", "<max-time>", "<permission>"],
			models: { fast: "sonnet", reasoning: "opus" },
			permissions: {
				"review-tool": ["<probe-bin>"],
				"repo-read": ["<repo-dir>"],
				web: ["web"],
			},
		},
	});

const runBin = (bin: string, args: readonly string[]): Ran => {
	const { status, stdout, stderr } = spawnSync(
		process.execPath,
		[bin, ...args],
		{ encoding: "utf8" },
	);

	return { exitCode: status, printed: stdout, complained: stderr };
};

const runProbe = (probe: string, args: readonly string[]): Ran => {
	const { status, stdout, stderr } = spawnSync(
		"env",
		[`REVIEW_PROBE=${probe}`, process.execPath, probeBin, ...args],
		{ encoding: "utf8" },
	);

	return { exitCode: status, printed: stdout, complained: stderr };
};

const prepareSession = (): PreparedSession => {
	const workdir = mkdtempSync(join(tmpdir(), "integration-lifecycle-"));
	const res = runBin(mainBin, ["prepare", preparePayload(served, workdir)]);
	const parsed = PreparedOutput.parse(JSON.parse(res.printed));
	const sessionId = z.string().parse(readdirSync(workdir)[0]);
	const sessionDir = join(workdir, sessionId);

	return {
		sessionId,
		sessionDir,
		sessionToken: parsed.session,
	};
};

const probeHandleFor = (
	name: string,
	{ sessionDir }: PreparedSession,
): string => Buffer.from(`${name}\n${sessionDir}`).toString("base64url");

const ackedProbe = (
	name: string,
): { readonly session: PreparedSession; readonly probe: string } => {
	const session = prepareSession();
	runBin(mainBin, [
		"dispatch",
		dispatchPayload(session.sessionToken, [], stubAgentBin()),
	]);
	const probe = probeHandleFor(name, session);
	RemainingOutput.parse(
		JSON.parse(runProbe(probe, ["ack", ackSentence]).printed),
	);

	return { session, probe };
};

const InstructionsOutput = z.object({
	workflow: z.array(z.string()),
	context: z.string(),
	usage: z.array(z.string()),
	request: z.string(),
});

export type { Ran };
export {
	ackedProbe,
	ackSentence,
	dispatchPayload,
	FailureOutput,
	fixtureRoot,
	InstructionsOutput,
	mainBin,
	PreparedOutput,
	preparePayload,
	prepareSession,
	probeHandleFor,
	RemainingOutput,
	runBin,
	runProbe,
	served,
	stubAgentBin,
};
