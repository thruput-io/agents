import {
	existsSync,
	readFileSync,
	statSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { Effect } from "effect";
import { parse } from "yaml";
import { DirectoryPath } from "../domain/directory-path.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import type { LaunchPlan } from "./launch-plan.ts";
import { launchProcess, stopPid } from "./process-control.ts";
import type { ProbeTimeouts } from "./timeouts.ts";

const PLAN_FILE = "plan.yaml";
const ACK_FILE = "acked";
const PID_FILE = "pid";

const markAcked = (sessionDir: string, probe: ProbeId): Effect.Effect<void> =>
	Effect.try(() => {
		writeFileSync(join(sessionDir, probe, ACK_FILE), "", "utf8");
	}).pipe(Effect.catch(() => Effect.void));

const clearAcked = (probeDir: string): void => {
	const ackFile = join(probeDir, ACK_FILE);
	if (existsSync(ackFile)) {
		unlinkSync(ackFile);
	}
};

const isTimedOut = (probeDir: string, timeouts: ProbeTimeouts): boolean => {
	const ackFile = join(probeDir, ACK_FILE);
	if (existsSync(ackFile)) {
		return Date.now() - statSync(ackFile).mtimeMs > timeouts.execTimeoutMs;
	}
	const pidFile = join(probeDir, PID_FILE);
	if (existsSync(pidFile)) {
		return Date.now() - statSync(pidFile).mtimeMs > timeouts.ackTimeoutMs;
	}
	return false;
};

const readPlan = (planFile: string): LaunchPlan => {
	const parsed: LaunchPlan = parse(readFileSync(planFile, "utf8"));
	return parsed;
};

const respawnProbe = (
	probeDir: string,
	probe: ProbeId,
	plan: LaunchPlan,
): Effect.Effect<void> =>
	DirectoryPath.from(join(probeDir, PID_FILE)).pipe(
		Effect.flatMap((pidFile) => stopPid(pidFile, probe)),
		Effect.catch(() => Effect.void),
		Effect.tap(() => Effect.sync(() => clearAcked(probeDir))),
		Effect.flatMap(() =>
			launchProcess(plan, probe).pipe(Effect.catch(() => Effect.void)),
		),
		Effect.asVoid,
	);

const reconcileProbe = (
	sessionDir: string,
	probe: ProbeId,
	timeouts: ProbeTimeouts,
): Effect.Effect<void> =>
	Effect.suspend(() => {
		const probeDir = join(sessionDir, probe);
		const planFile = join(probeDir, PLAN_FILE);
		if (!(isTimedOut(probeDir, timeouts) && existsSync(planFile))) {
			return Effect.void;
		}
		return respawnProbe(probeDir, probe, readPlan(planFile));
	}).pipe(Effect.catch(() => Effect.void));

export { markAcked, reconcileProbe };
