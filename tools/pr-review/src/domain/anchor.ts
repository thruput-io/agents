import type {
	FileAnchor,
	LineAnchor,
	SurfaceFile,
} from "../generated/domain/domain.g.ts";

const COLON_CODE = 58;

const isSurfaceLine = (
	line: string | { readonly idToReportViolationOn: string },
): line is { readonly idToReportViolationOn: string } => line instanceof Object;

interface AnchorCases<Result> {
	readonly line: (anchor: LineAnchor) => Result;
	readonly file: (anchor: FileAnchor) => Result;
}

class Anchor {
	private readonly checkCovered: (file: SurfaceFile) => boolean;
	private readonly dispatch: <Result>(cases: AnchorCases<Result>) => Result;

	private constructor(
		checkCovered: (file: SurfaceFile) => boolean,
		dispatch: <Result>(cases: AnchorCases<Result>) => Result,
	) {
		this.checkCovered = checkCovered;
		this.dispatch = dispatch;
		Object.freeze(this);
	}

	static line(data: LineAnchor): Anchor {
		const expected = [data.file, data.line].join(
			String.fromCharCode(COLON_CODE),
		);
		return new Anchor(
			(file) =>
				file.fragments.some(
					(fragment) =>
						Object.keys(fragment).length > 2 &&
						fragment.lines.some(
							(line) =>
								isSurfaceLine(line) && line.idToReportViolationOn === expected,
						),
				),
			(cases) => cases.line(data),
		);
	}

	static file(data: FileAnchor): Anchor {
		return new Anchor(
			(file) => file.path === data.file,
			(cases) => cases.file(data),
		);
	}

	isCoveredBy(file: SurfaceFile): boolean {
		return this.checkCovered(file);
	}

	classify<Result>(cases: AnchorCases<Result>): Result {
		return this.dispatch(cases);
	}
}

export { Anchor };
