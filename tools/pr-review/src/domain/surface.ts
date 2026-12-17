import { Effect } from "effect";
import type {
	LedgerAnchor,
	SurfaceFile,
	Verdict,
} from "../generated/domain/domain.g.ts";
import { NoPage, NotValid } from "./errors.ts";
import { Forward } from "./forward.ts";
import { isLineAnchor, isViolation } from "./review-verdicts.ts";

type PageStanding = readonly [
	readonly Forward[],
	readonly Forward[],
	SurfaceFile,
];

const COLON_CODE = 58;

const isSurfaceLine = (
	line: string | { readonly idToReportViolationOn: string },
): line is { readonly idToReportViolationOn: string } => line instanceof Object;

const fileCovers = (file: SurfaceFile, anchor: LedgerAnchor): boolean => {
	if (isLineAnchor(anchor)) {
		const expected = [anchor.file, anchor.line].join(
			String.fromCharCode(COLON_CODE),
		);
		return file.fragments.some(
			(fragment) =>
				Object.keys(fragment).length > 2 &&
				fragment.lines.some(
					(line) =>
						isSurfaceLine(line) && line.idToReportViolationOn === expected,
				),
		);
	}
	return file.path === anchor.file;
};

class Surface {
	private readonly files: readonly SurfaceFile[];

	private constructor(files: readonly SurfaceFile[]) {
		this.files = Object.freeze([...files]);
		Object.freeze(this);
	}

	static of(files: readonly SurfaceFile[]): Surface {
		return new Surface(files);
	}

	page(steps: readonly Forward[]): Effect.Effect<PageStanding, NoPage> {
		const file = this.files[steps.length - 1];
		if (file === undefined) {
			return Effect.fail(NoPage);
		}
		const total = this.files.map(() => Forward.create());
		return Effect.succeed([steps, total, file] as const);
	}

	verify(verdict: Verdict): Effect.Effect<Verdict, NotValid> {
		if (!isViolation(verdict)) {
			return Effect.succeed(verdict);
		}
		if (this.files.some((file) => fileCovers(file, verdict.anchor))) {
			return Effect.succeed(verdict);
		}
		return Effect.fail(NotValid);
	}
}

export type { PageStanding };
export { Surface };
