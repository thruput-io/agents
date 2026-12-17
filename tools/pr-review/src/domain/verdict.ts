import { Effect } from "effect";
import type {
	Clean,
	FileAnchor,
	LineAnchor,
	NotApplicable,
	SurfaceFile,
	Verdict,
	Violation,
} from "../generated/domain/domain.g.ts";
import type { Anchor } from "./anchor.ts";
import { NotValid } from "./errors.ts";
import { RuleId } from "./rule-id.ts";

type LineFinding = readonly [RuleId, Violation, LineAnchor];
type FileFinding = readonly [RuleId, Violation, FileAnchor];

class VerdictState {
	private readonly data: Verdict;
	private readonly checkSurface: (
		files: readonly SurfaceFile[],
	) => Effect.Effect<Verdict, NotValid>;
	private readonly collect: (
		lineLevel: LineFinding[],
		fileLevel: FileFinding[],
	) => void;

	private constructor(
		data: Verdict,
		checkSurface: (
			files: readonly SurfaceFile[],
		) => Effect.Effect<Verdict, NotValid>,
		collect: (lineLevel: LineFinding[], fileLevel: FileFinding[]) => void,
	) {
		this.data = data;
		this.checkSurface = checkSurface;
		this.collect = collect;
		Object.freeze(this);
	}

	static clean(data: Clean): VerdictState {
		return new VerdictState(
			data,
			() => Effect.succeed(data),
			() => undefined,
		);
	}

	static notApplicable(data: NotApplicable): VerdictState {
		return new VerdictState(
			data,
			() => Effect.succeed(data),
			() => undefined,
		);
	}

	static violation(data: Violation, anchor: Anchor): VerdictState {
		const id = RuleId.of(data.ruleId);
		return new VerdictState(
			data,
			(files) => {
				if (files.some((file) => anchor.isCoveredBy(file))) {
					return Effect.succeed(data);
				}
				return Effect.fail(NotValid);
			},
			(lineLevel, fileLevel) => {
				anchor.classify({
					line: (lineAnchor: LineAnchor): void => {
						lineLevel.push([id, data, lineAnchor]);
					},
					file: (fileAnchor: FileAnchor): void => {
						fileLevel.push([id, data, fileAnchor]);
					},
				});
			},
		);
	}

	verifyIn(files: readonly SurfaceFile[]): Effect.Effect<Verdict, NotValid> {
		return this.checkSurface(files);
	}

	collectInto(lineLevel: LineFinding[], fileLevel: FileFinding[]): void {
		this.collect(lineLevel, fileLevel);
	}

	raw(): Verdict {
		return this.data;
	}
}

export type { FileFinding, LineFinding };
export { VerdictState };
