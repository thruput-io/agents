import {
	closeSync,
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import process from "node:process";
import { Effect } from "effect";
import { x } from "tinyexec";
import treeKill from "tree-kill";
import { stringify } from "yaml";
import type { DirectoryPath } from "../domain/directory-path.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import type { LaunchPlan } from "./launch-plan.ts";

const DECIMAL_RADIX = 10;
const STARTUP_WINDOW = Object.freeze({ ms: 500 });

const openDetached = (plan: LaunchPlan): ReturnType<typeof x>["process"] => {
	plan.isolatedDir.format((raw) => mkdirSync(raw, { recursive: true }));
	plan.cwd.format((raw) => mkdirSync(raw, { recursive: true }));
	plan.probeDir
		.child("plan.yaml")
		.format((raw) => writeFileSync(raw, stringify(plan), "utf8"));
	plan.promptFile.format((raw) => writeFileSync(raw, plan.prompt, "utf8"));
	const fds = [
		plan.promptFile.format((raw) => openSync(raw, "r")),
		plan.logFile.format((raw) => openSync(raw, "a")),
		plan.errFile.format((raw) => openSync(raw, "a")),
	] as const;
	const proc = x(plan.bin, [...plan.args], {
		persist: true,
		nodeOptions: {
			cwd: plan.cwd.format((raw) => raw),
			env: Object.fromEntries(plan.envEntries),
			stdio: [...fds],
		},
	});
	const child = proc.process;
	for (const fd of fds) {
		closeSync(fd);
	}
	return child;
};

const readErrDetails = (errFile: DirectoryPath, code: number): string => {
	if (errFile.format(existsSync)) {
		const text = errFile.format((raw) => readFileSync(raw, "utf8")).trim();
		if (text.length > 0) {
			return text;
		}
	}
	return `exited with code ${String(code)}`;
};

const awaitStartup = (
	child: NonNullable<ReturnType<typeof x>["process"]>,
	plan: LaunchPlan,
	id: ProbeId,
): Promise<ProbeId> =>
	new Promise<ProbeId>((resolvePromise, rejectPromise) => {
		if (child.exitCode !== null) {
			if (child.exitCode !== 0) {
				rejectPromise(new Error(readErrDetails(plan.errFile, child.exitCode)));
				return;
			}
			resolvePromise(id);
			return;
		}
		const timer = setTimeout(() => {
			child.unref();
			resolvePromise(id);
		}, STARTUP_WINDOW.ms);
		child.once("exit", (code: number | null) => {
			clearTimeout(timer);
			if (code !== null && code !== 0) {
				rejectPromise(new Error(readErrDetails(plan.errFile, code)));
				return;
			}
			resolvePromise(id);
		});
	});

const spawnProbe = (plan: LaunchPlan, id: ProbeId): Promise<ProbeId> =>
	new Promise<ProbeId>((resolvePromise, rejectPromise) => {
		const child = openDetached(plan);
		if (child === undefined) {
			rejectPromise(new Error("spawn failed"));
			return;
		}
		child.once("error", (err: Error) => rejectPromise(err));
		child.once("spawn", () => {
			if (child.pid !== undefined) {
				const pidText = String(child.pid);
				plan.pidFile.format((raw) => writeFileSync(raw, pidText, "utf8"));
			}
			awaitStartup(child, plan, id).then(resolvePromise, rejectPromise);
		});
	});

const keepAlive = (): void => {
	process.listenerCount("SIGTERM");
};

const killTree = (pid: number): Promise<void> =>
	new Promise<void>((resolvePromise, rejectPromise) => {
		process.once("SIGTERM", keepAlive);
		treeKill(pid, "SIGTERM", (err?: Error) => {
			process.off("SIGTERM", keepAlive);
			if (err !== undefined) {
				rejectPromise(err);
				return;
			}
			resolvePromise();
		});
	});

const readPid = (pidFile: DirectoryPath): Effect.Effect<number, Error> =>
	Effect.try((): number =>
		Number.parseInt(
			pidFile.format((raw) => readFileSync(raw, "utf8")).trim(),
			DECIMAL_RADIX,
		),
	).pipe(
		Effect.filterOrFail(
			(pid: number): boolean => Number.isInteger(pid) && pid > 0,
			(): Error => new Error("invalid pid"),
		),
	);

const unlinkPid = (pidFile: DirectoryPath): Effect.Effect<void> =>
	Effect.try((): void => pidFile.format(unlinkSync)).pipe(
		Effect.catch(() => Effect.void),
	);

const stopPid = (pidFile: DirectoryPath, id: ProbeId): Effect.Effect<ProbeId> =>
	readPid(pidFile).pipe(
		Effect.flatMap((pid: number) =>
			Effect.tryPromise((): Promise<void> => killTree(pid)).pipe(
				Effect.catch(() => Effect.void),
				Effect.flatMap(() => unlinkPid(pidFile)),
			),
		),
		Effect.catch(() => Effect.void),
		Effect.as(id),
	);

const launchProcess = (
	plan: LaunchPlan,
	id: ProbeId,
): Effect.Effect<ProbeId, Error> =>
	Effect.tryPromise((): Promise<ProbeId> => spawnProbe(plan, id));

export { launchProcess, stopPid };
