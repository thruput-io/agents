import type { ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Effect } from "effect";
import { Document, parseDocument } from "yaml";
import { DirectoryPath } from "../domain/directory-path.ts";
import { LaunchCommand } from "./launch-command.ts";
import { ProbePrompt } from "./probe-prompt.ts";

interface PlanLocations {
	readonly at: (probeDir: DirectoryPath, cwd: DirectoryPath) => PlanDocument;
}

class PlanDocument {
	private readonly command: LaunchCommand;
	private readonly prompt: ProbePrompt;
	private readonly probeDir: DirectoryPath;
	private readonly cwd: DirectoryPath;

	private constructor(
		command: LaunchCommand,
		prompt: ProbePrompt,
		dirs: Readonly<{
			readonly probeDir: DirectoryPath;
			readonly cwd: DirectoryPath;
		}>,
	) {
		this.command = command;
		this.prompt = prompt;
		this.probeDir = dirs.probeDir;
		this.cwd = dirs.cwd;
		Object.freeze(this);
	}

	private static parsePaths(
		doc: Document,
	): Effect.Effect<
		Readonly<{ readonly probeDir: DirectoryPath; readonly cwd: DirectoryPath }>,
		Error
	> {
		const rawProbe = doc.get("probeDir");
		const rawCwd = doc.get("cwd");
		if (typeof rawProbe !== "string" || typeof rawCwd !== "string") {
			return Effect.fail(new Error("invalid launch plan"));
		}
		const fail = (): Error => new Error("invalid launch plan");
		return Effect.all({
			probeDir: DirectoryPath.from(rawProbe).pipe(Effect.mapError(fail)),
			cwd: DirectoryPath.from(rawCwd).pipe(Effect.mapError(fail)),
		});
	}

	static of(command: LaunchCommand, prompt: ProbePrompt): PlanLocations {
		return Object.freeze({
			at: (probeDir: DirectoryPath, cwd: DirectoryPath): PlanDocument =>
				new PlanDocument(command, prompt, { probeDir, cwd }),
		});
	}

	static read(planFile: DirectoryPath): Effect.Effect<PlanDocument, Error> {
		return Effect.try({
			try: () =>
				parseDocument(planFile.format((raw) => readFileSync(raw, "utf8"))),
			catch: () => new Error("invalid launch plan"),
		}).pipe(
			Effect.flatMap((doc) => {
				if (doc.errors.length > 0) {
					return Effect.fail(new Error("invalid launch plan"));
				}
				return Effect.all({
					command: LaunchCommand.fromYaml(doc),
					prompt: ProbePrompt.fromYaml(doc),
					paths: PlanDocument.parsePaths(doc),
				});
			}),
			Effect.map(
				(parsed) =>
					new PlanDocument(parsed.command, parsed.prompt, parsed.paths),
			),
		);
	}

	pidFile(): DirectoryPath {
		return this.probeDir.child("pid");
	}

	errFile(): DirectoryPath {
		return this.probeDir.child("agent.err");
	}

	stage(): Effect.Effect<DirectoryPath, Error> {
		const planFile = this.probeDir.child("plan.yaml");
		const doc = this.prompt.writeInto(this.command.writeInto(new Document({})));
		this.probeDir.format((p) => doc.set("probeDir", p));
		this.cwd.format((c) => doc.set("cwd", c));
		return Effect.try(() => {
			this.probeDir
				.child("isolated")
				.format((raw) => mkdirSync(raw, { recursive: true }));
			this.cwd.format((raw) => mkdirSync(raw, { recursive: true }));
			planFile.format((raw) => writeFileSync(raw, doc.toString(), "utf8"));
		}).pipe(
			Effect.flatMap(() => this.prompt.writeFile(this.probeDir)),
			Effect.as(planFile),
		);
	}

	spawn(): Effect.Effect<ChildProcess, Error> {
		return this.stage().pipe(
			Effect.flatMap(() => this.command.spawnIn(this.probeDir, this.cwd)),
		);
	}
}

Object.freeze(PlanDocument);

export { PlanDocument };
