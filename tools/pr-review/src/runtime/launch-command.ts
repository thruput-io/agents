import type { ChildProcess } from "node:child_process";
import { closeSync, openSync, writeFileSync } from "node:fs";
import { Effect } from "effect";
import { x } from "tinyexec";
import { type Document, isMap, isScalar, isSeq } from "yaml";
import type { DirectoryPath } from "../domain/directory-path.ts";

class LaunchCommand {
	private readonly bin: string;
	private readonly args: readonly string[];
	private readonly env: Readonly<Record<string, string>>;
	private readonly prompt: string;

	private constructor(
		bin: string,
		args: readonly string[],
		meta: Readonly<{
			readonly env: Readonly<Record<string, string>>;
			readonly prompt: string;
		}>,
	) {
		this.bin = bin;
		this.args = Object.freeze([...args]);
		this.env = Object.freeze({ ...meta.env });
		this.prompt = meta.prompt;
		Object.freeze(this);
	}

	private static parseArgs(
		doc: Document,
	): Effect.Effect<readonly string[], Error> {
		const node = doc.get("args", true);
		if (!isSeq(node)) {
			return Effect.fail(new Error("invalid launch plan"));
		}
		return Effect.forEach(node.items, (item) => {
			if (isScalar(item) && typeof item.value === "string") {
				return Effect.succeed(item.value);
			}
			return Effect.fail(new Error("invalid launch plan"));
		});
	}

	private static parseEnv(
		doc: Document,
	): Effect.Effect<Readonly<Record<string, string>>, Error> {
		const node = doc.get("env", true);
		if (!isMap(node)) {
			return Effect.fail(new Error("invalid launch plan"));
		}
		return Effect.forEach(node.items, (pair) => {
			if (
				isScalar(pair.key) &&
				typeof pair.key.value === "string" &&
				isScalar(pair.value) &&
				typeof pair.value.value === "string"
			) {
				return Effect.succeed([pair.key.value, pair.value.value] as const);
			}
			return Effect.fail(new Error("invalid launch plan"));
		}).pipe(Effect.map(Object.fromEntries));
	}

	static fromYaml(doc: Document): Effect.Effect<LaunchCommand, Error> {
		const bin = doc.get("bin");
		const prompt = doc.get("prompt");
		if (
			typeof bin !== "string" ||
			bin.length === 0 ||
			typeof prompt !== "string"
		) {
			return Effect.fail(new Error("invalid launch plan"));
		}
		return Effect.all({
			args: LaunchCommand.parseArgs(doc),
			env: LaunchCommand.parseEnv(doc),
		}).pipe(
			Effect.map((p) => new LaunchCommand(bin, p.args, { env: p.env, prompt })),
		);
	}

	writeInto(doc: Document): Document {
		doc.set("bin", this.bin);
		doc.set("args", [...this.args]);
		doc.set("env", { ...this.env });
		doc.set("prompt", this.prompt);
		return doc;
	}

	writePrompt(probeDir: DirectoryPath): Effect.Effect<DirectoryPath, Error> {
		const file = probeDir.child("prompt.txt");
		return Effect.try(() => {
			file.format((r) => writeFileSync(r, this.prompt, "utf8"));
			return file;
		});
	}

	spawnIn(
		probeDir: DirectoryPath,
		cwd: DirectoryPath,
	): Effect.Effect<ChildProcess, Error> {
		return Effect.try(() => {
			const fds = [
				probeDir.child("prompt.txt").format((r) => openSync(r, "r")),
				probeDir.child("agent.log").format((r) => openSync(r, "a")),
				probeDir.child("agent.err").format((r) => openSync(r, "a")),
			] as const;
			const proc = cwd.format((rawCwd) =>
				x(this.bin, [...this.args], {
					persist: true,
					nodeOptions: { cwd: rawCwd, env: { ...this.env }, stdio: [...fds] },
				}),
			);
			fds.forEach(closeSync);
			return proc.process;
		}).pipe(
			Effect.flatMap((child) => {
				if (child === undefined) {
					return Effect.fail(new Error("spawn failed"));
				}
				return Effect.succeed(child);
			}),
		);
	}
}

Object.freeze(LaunchCommand);

export { LaunchCommand };
