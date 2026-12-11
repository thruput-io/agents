import type { SurfaceHunk } from "./surface-hunk.ts";

class Page {
	private readonly filePath: string;
	private readonly items: readonly SurfaceHunk[];

	private constructor(path: string, hunks: readonly SurfaceHunk[]) {
		this.filePath = path;
		this.items = Object.freeze([...hunks]);
		Object.freeze(this);
	}

	static of(path: string, hunks: readonly SurfaceHunk[]): Page {
		return new Page(path, hunks);
	}

	path(): string {
		return this.filePath;
	}

	hunks(): readonly SurfaceHunk[] {
		return this.items;
	}
}

export { Page };
