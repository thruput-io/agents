import { Effect } from "effect";
import type {
	Forward,
	LedgerPersistence,
	NoPage,
	NotAcknowledged,
	NotValid,
	PageStanding,
	Probe,
	Session,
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
		[probe, session]: readonly [Probe, Session],
		steps: readonly Forward[],
	): Turned {
		return requireAcknowledged(this.ledgers, [probe, session]).pipe(
			Effect.flatMap(() => this.surfaces.read(session)),
			Effect.flatMap((surface) => surface.page(steps)),
		);
	}
}

export { PagingController };
