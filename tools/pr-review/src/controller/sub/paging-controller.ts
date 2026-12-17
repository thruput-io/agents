import { Effect } from "effect";
import type {
	DirectoryPath,
	Forward,
	LedgerPersistence,
	NoPage,
	NotAcknowledged,
	NotValid,
	PageStanding,
	Probe,
	SurfacePersistence,
} from "../../domain/index.ts";
import { requireAcknowledged } from "./acknowledged.ts";

type Turned = Effect.Effect<PageStanding, NotValid | NoPage | NotAcknowledged>;

class PagingController {
	private readonly ledgers: LedgerPersistence;
	private readonly surfaces: SurfacePersistence;

	private constructor(
		ledgers: LedgerPersistence,
		surfaces: SurfacePersistence,
	) {
		this.ledgers = ledgers;
		this.surfaces = surfaces;
	}

	static over(
		ledgers: LedgerPersistence,
		surfaces: SurfacePersistence,
	): PagingController {
		return new PagingController(ledgers, surfaces);
	}

	page(
		target: readonly [Probe, DirectoryPath],
		steps: readonly Forward[],
	): Turned {
		const [, directory] = target;
		return requireAcknowledged(this.ledgers, target).pipe(
			Effect.flatMap(() => this.surfaces.read(directory)),
			Effect.flatMap((surface) => surface.page(steps)),
		);
	}
}

export { PagingController };
