import { Effect } from "effect";
import type {
	Forward,
	NoPage,
	NotAcknowledged,
	NotValid,
	PageStanding,
	Pages,
	Probe,
	ValidatedWorkdir,
	Workdir,
} from "../../domain/index.ts";

type Turned = Effect.Effect<PageStanding, NotValid | NoPage | NotAcknowledged>;

class PagingController {
	private readonly workdirOf: (directory: string) => Workdir;
	private readonly pagesOf: (directory: string) => Pages;

	private constructor(
		workdirOf: (directory: string) => Workdir,
		pagesOf: (directory: string) => Pages,
	) {
		this.workdirOf = workdirOf;
		this.pagesOf = pagesOf;
	}

	static over(
		workdirOf: (directory: string) => Workdir,
		pagesOf: (directory: string) => Pages,
	): PagingController {
		return new PagingController(workdirOf, pagesOf);
	}

	page(
		[probe, directory]: readonly [Probe, string],
		steps: readonly Forward[],
	): Turned {
		return this.workdirOf(directory)
			.open()
			.pipe(
				Effect.flatMap((workdir: ValidatedWorkdir) =>
					workdir.probe(probe).ledger().acknowledged(),
				),
				Effect.flatMap(() => this.pagesOf(directory).viewAt(steps)),
			);
	}
}

export { PagingController };
