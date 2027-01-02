import { writeFileSync } from "node:fs";
import { Effect } from "effect";
import type { Document } from "yaml";
import type { DirectoryPath } from "../domain/directory-path.ts";

class ProbePrompt {
	private readonly text: string;

	private constructor(body: Readonly<{ readonly text: string }>) {
		this.text = body.text;
		Object.freeze(this);
	}

	static forBin(probeBin: DirectoryPath): ProbePrompt {
		return new ProbePrompt({
			text: probeBin.format(
				(bin) =>
					`Run node ${bin} instructions and follow every instruction it returns.`,
			),
		});
	}

	static fromYaml(doc: Document): Effect.Effect<ProbePrompt, Error> {
		const raw = doc.get("prompt");
		if (typeof raw !== "string") {
			return Effect.fail(new Error("invalid launch plan"));
		}
		return Effect.succeed(new ProbePrompt({ text: raw }));
	}

	writeInto(doc: Document): Document {
		doc.set("prompt", this.text);
		return doc;
	}

	writeFile(probeDir: DirectoryPath): Effect.Effect<DirectoryPath, Error> {
		const file = probeDir.child("prompt.txt");
		return Effect.try(() => {
			file.format((raw) => writeFileSync(raw, this.text, "utf8"));
			return file;
		});
	}
}

Object.freeze(ProbePrompt);

export { ProbePrompt };
