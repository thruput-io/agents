import { Effect } from "effect";
import type {
	ChangedFilesManifestOutput,
	FileAnchor,
	LineAnchor,
	SurfaceFile,
} from "../generated/domain/domain.g.ts";
import type { Anchor } from "./anchor.ts";
import { NoPage, NotValid } from "./errors.ts";
import { Forward } from "./forward.ts";
import { PreparedReview } from "./prepared-review.ts";
import type { ReviewThreads } from "./review-threads.ts";
import type { Session } from "./session.ts";

interface ValidAnchorMatch<Result> {
	readonly file: (anchor: ValidFileAnchor) => Result;
	readonly line: (anchor: ValidLineAnchor) => Result;
}

interface ValidAnchor {
	readonly classify: <Result>(cases: ValidAnchorMatch<Result>) => Result;
}

interface ValidFileAnchor extends ValidAnchor {
	readonly format: <Result>(render: (anchor: FileAnchor) => Result) => Result;
}

interface ValidLineAnchor extends ValidAnchor {
	readonly format: <Result>(render: (anchor: LineAnchor) => Result) => Result;
}

type PageStanding = readonly [
	readonly Forward[],
	readonly Forward[],
	SurfaceFile,
];

interface ChangedPathsTarget {
	readonly acceptPaths: (manifest: ChangedFilesManifestOutput) => void;
}

interface Surface {
	readonly anchor: (anchor: Anchor) => Effect.Effect<ValidAnchor, NotValid>;
	readonly deliverPathsTo: (target: ChangedPathsTarget) => void;
	readonly page: (
		steps: readonly Forward[],
	) => Effect.Effect<PageStanding, NoPage>;
	readonly preparedFor: (
		session: Session,
		threads: ReviewThreads,
	) => PreparedReview;
}

const validFileAnchor = (data: FileAnchor): ValidFileAnchor =>
	Object.freeze({
		classify: <Result>(cases: ValidAnchorMatch<Result>): Result =>
			cases.file(validFileAnchor(data)),
		format: <Result>(render: (anchor: FileAnchor) => Result): Result =>
			render(data),
	});

const validLineAnchor = (data: LineAnchor): ValidLineAnchor =>
	Object.freeze({
		classify: <Result>(cases: ValidAnchorMatch<Result>): Result =>
			cases.line(validLineAnchor(data)),
		format: <Result>(render: (anchor: LineAnchor) => Result): Result =>
			render(data),
	});

class SurfaceImpl implements Surface {
	private readonly files: readonly SurfaceFile[];

	private constructor(files: readonly SurfaceFile[]) {
		this.files = Object.freeze([...files]);
		Object.freeze(this);
	}

	static of(files: readonly SurfaceFile[]): Surface {
		return new SurfaceImpl(files);
	}

	page(steps: readonly Forward[]): Effect.Effect<PageStanding, NoPage> {
		const file = this.files[steps.length - 1];
		if (file === undefined) {
			return Effect.fail(NoPage);
		}
		const total = this.files.map((): Forward => Forward.create());
		return Effect.succeed([steps, total, file] as const);
	}

	anchor(candidate: Anchor): Effect.Effect<ValidAnchor, NotValid> {
		if (!this.files.some((file) => candidate.isCoveredBy(file))) {
			return Effect.fail(NotValid);
		}
		return Effect.succeed(
			candidate.classify<ValidAnchor>({
				file: validFileAnchor,
				line: validLineAnchor,
			}),
		);
	}

	deliverPathsTo(target: ChangedPathsTarget): void {
		const changedFiles = this.files.map((entry) => entry.path);
		Object.freeze(changedFiles);
		target.acceptPaths(Object.freeze({ changedFiles }));
	}

	preparedFor(session: Session, threads: ReviewThreads): PreparedReview {
		const changedFiles = this.files.map((entry) => entry.path);
		return PreparedReview.of(session, { changedFiles }, threads);
	}
}

const ValidFileAnchor: { readonly of: (data: FileAnchor) => ValidFileAnchor } =
	{ of: validFileAnchor };
const ValidLineAnchor: { readonly of: (data: LineAnchor) => ValidLineAnchor } =
	{ of: validLineAnchor };
const Surface: { readonly of: (files: readonly SurfaceFile[]) => Surface } = {
	of: SurfaceImpl.of,
};

export type { PageStanding, ValidAnchor };
export { Surface, ValidFileAnchor, ValidLineAnchor };
