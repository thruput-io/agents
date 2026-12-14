import type {
	LedgerAnchor,
	SurfaceFile,
} from "../generated/domain/domain.g.ts";

class Surface {
	private readonly file: SurfaceFile;

	private constructor(file: SurfaceFile) {
		this.file = file;
		Object.freeze(this);
	}

	static of(file: SurfaceFile): Surface {
		return new Surface(file);
	}

	static shapeOf(surface: Surface): SurfaceFile {
		return surface.file;
	}

	covers(anchor: LedgerAnchor): boolean {
		if ("line" in anchor && typeof anchor.line === "number") {
			const expected = `${anchor.file}:${anchor.line}`;

			return this.file.fragments.some(
				(fragment) =>
					fragment.kind === "surface" &&
					fragment.lines.some(
						(line) => line.idToReportViolationOn === expected,
					),
			);
		}

		return this.file.path === anchor.file;
	}
}

export { Surface };
