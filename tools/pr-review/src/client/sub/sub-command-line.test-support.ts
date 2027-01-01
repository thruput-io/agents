import { Buffer } from "node:buffer";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { SESSION_SEP, Session } from "../../domain/session.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { ProbeHandle } from "../common/probe-handle.ts";
import { BriefingProbeReader } from "./sub-command-line.ts";
import { ProgressProbeReader } from "./sub-progress-command-line.ts";

interface SubProbeFixture {
	readonly session: Session;
	readonly briefing: BriefingProbeReader;
	readonly progress: ProgressProbeReader;
}

const TARGET = "https://github.com/org/repo/pull/1";

const createSubProbeFixture = (): SubProbeFixture => {
	const workPath = join(
		mkdtempSync(join(tmpdir(), "cmd-sub-")),
		`sess${SESSION_SEP}${encodeURIComponent(TARGET)}`,
	);
	mkdirSync(workPath, { recursive: true });
	const session = Session.of(
		Effect.runSync(DirectoryPath.from(workPath)),
		TargetUrl.of(TARGET),
	);
	const handle = ProbeHandle.from(
		Buffer.from(`Purpose\n${workPath}`).toString("base64url"),
	);
	return {
		session,
		briefing: BriefingProbeReader.forHandle(handle),
		progress: ProgressProbeReader.forHandle(handle),
	};
};

export { createSubProbeFixture };
