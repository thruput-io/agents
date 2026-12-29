import type {
	ContextFile,
	FullContextManifestOutput,
} from "../generated/domain/domain.g.ts";

interface FullContextTarget {
	readonly acceptManifest: (manifest: FullContextManifestOutput) => void;
}

const freezeFile = (entry: ContextFile): ContextFile => {
	const lines = Array.from(entry.lines);
	Object.freeze(lines);
	return Object.freeze({ path: entry.path, lines });
};

const freezeManifest = (
	manifest: FullContextManifestOutput,
): FullContextManifestOutput => {
	const files = manifest.files.map(freezeFile);
	Object.freeze(files);
	return Object.freeze({ files });
};

class FullContext {
	private readonly manifest: FullContextManifestOutput;

	private constructor(manifest: FullContextManifestOutput) {
		this.manifest = freezeManifest(manifest);
		Object.freeze(this);
	}

	static of(manifest: FullContextManifestOutput): FullContext {
		return new FullContext(manifest);
	}

	deliverTo(target: FullContextTarget): void {
		target.acceptManifest(this.manifest);
	}
}

export type { FullContextTarget };
export { FullContext };
