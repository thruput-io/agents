import { Effect } from "effect";
import {
	Clean,
	type FileAnchor,
	LineAnchor,
	type NotApplicable,
	type SurfaceFile,
	type Verdict,
	Violation,
} from "../generated/domain/domain.g.ts";
import { Anchor } from "./anchor.ts";
import { NotValid } from "./errors.ts";
import { RuleId } from "./rule-id.ts";

const isLineAnchor = (anchor: LineAnchor | FileAnchor): anchor is LineAnchor =>
	Object.hasOwn(anchor, LineAnchor.keyof().enum.line);

type LineFinding = readonly [RuleId, Violation, LineAnchor];
type FileFinding = readonly [RuleId, Violation, FileAnchor];

interface VerdictCases<Result> {
	readonly lineViolation: (finding: LineFinding) => Result;
	readonly fileViolation: (finding: FileFinding) => Result;
	readonly clean: (data: Verdict) => Result;
	readonly notApplicable: (data: Verdict) => Result;
}

interface VerdictHandlers {
	readonly checkSurface: (
		files: readonly SurfaceFile[],
	) => Effect.Effect<Verdict, NotValid>;
	readonly collect: (
		lineLevel: LineFinding[],
		fileLevel: FileFinding[],
	) => void;
	readonly dispatch: <Result>(cases: VerdictCases<Result>) => Result;
}

class VerdictState {
	private readonly data: Verdict;
	private readonly checkSurface: VerdictHandlers["checkSurface"];
	private readonly collect: VerdictHandlers["collect"];
	private readonly dispatch: VerdictHandlers["dispatch"];

	private constructor(data: Verdict, handlers: VerdictHandlers) {
		this.data = data;
		this.checkSurface = handlers.checkSurface;
		this.collect = handlers.collect;
		this.dispatch = handlers.dispatch;
		Object.freeze(this);
	}

	static clean(data: Clean): VerdictState {
		return new VerdictState(data, {
			checkSurface: (): Effect.Effect<Verdict, NotValid> =>
				Effect.succeed(data),
			collect: (): void => undefined,
			dispatch: <Result>(cases: VerdictCases<Result>): Result =>
				cases.clean(data),
		});
	}

	static notApplicable(data: NotApplicable): VerdictState {
		return new VerdictState(data, {
			checkSurface: (): Effect.Effect<Verdict, NotValid> =>
				Effect.succeed(data),
			collect: (): void => undefined,
			dispatch: <Result>(cases: VerdictCases<Result>): Result =>
				cases.notApplicable(data),
		});
	}

	static violation(data: Violation, anchor: Anchor): VerdictState {
		const id = RuleId.of(data.ruleId);
		return new VerdictState(data, {
			checkSurface: (
				files: readonly SurfaceFile[],
			): Effect.Effect<Verdict, NotValid> => {
				if (files.some((file) => anchor.isCoveredBy(file))) {
					return Effect.succeed(data);
				}
				return Effect.fail(NotValid);
			},
			collect: (lineLevel: LineFinding[], fileLevel: FileFinding[]): void => {
				anchor.classify({
					line: (lineAnchor: LineAnchor): void => {
						lineLevel.push([id, data, lineAnchor]);
					},
					file: (fileAnchor: FileAnchor): void => {
						fileLevel.push([id, data, fileAnchor]);
					},
				});
			},
			dispatch: <Result>(cases: VerdictCases<Result>): Result =>
				anchor.classify({
					line: (lineAnchor: LineAnchor): Result =>
						cases.lineViolation([id, data, lineAnchor]),
					file: (fileAnchor: FileAnchor): Result =>
						cases.fileViolation([id, data, fileAnchor]),
				}),
		});
	}

	static from(data: Verdict): VerdictState {
		if (data.type === Violation.shape.type.value) {
			if (isLineAnchor(data.anchor)) {
				return VerdictState.violation(data, Anchor.line(data.anchor));
			}
			return VerdictState.violation(
				data,
				Anchor.file({ file: data.anchor.file }),
			);
		}
		if (data.type === Clean.shape.type.value) {
			return VerdictState.clean(data);
		}
		return VerdictState.notApplicable(data);
	}

	verifyIn(files: readonly SurfaceFile[]): Effect.Effect<Verdict, NotValid> {
		return this.checkSurface(files);
	}

	collectInto(lineLevel: LineFinding[], fileLevel: FileFinding[]): void {
		this.collect(lineLevel, fileLevel);
	}

	match<Result>(cases: VerdictCases<Result>): Result {
		return this.dispatch(cases);
	}

	raw(): Verdict {
		return this.data;
	}
}

export type { FileFinding, LineFinding };
export { VerdictState };
