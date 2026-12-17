import { Effect } from "effect";
import type { SurfaceFile, Verdict } from "../generated/domain/domain.g.ts";
import { NoPage, type NotValid } from "./errors.ts";
import { Forward } from "./forward.ts";
import type { VerdictState } from "./verdict.ts";

type PageStanding = readonly [
	readonly Forward[],
	readonly Forward[],
	SurfaceFile,
];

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

	verify(verdict: VerdictState): Effect.Effect<Verdict, NotValid> {
		return verdict.verifyIn(this.files);
	}
}

export type { PageStanding };
export { Surface };
