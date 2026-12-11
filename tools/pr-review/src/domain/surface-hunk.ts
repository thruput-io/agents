import type { SurfaceLine } from "./surface-line.ts";

class SurfaceHunk {
	private readonly items: readonly SurfaceLine[];

	private constructor(lines: readonly SurfaceLine[]) {
		this.items = Object.freeze([...lines]);
		Object.freeze(this);
	}

	static of(lines: readonly SurfaceLine[]): SurfaceHunk {
		return new SurfaceHunk(lines);
	}

	lines(): readonly SurfaceLine[] {
		return this.items;
	}
}

export { SurfaceHunk };
