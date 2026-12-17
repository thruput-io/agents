import { Effect } from "effect";
import type {
	ChangePersistence,
	Forward,
	LedgerPersistence,
	NoPage,
	NotValid,
	PageStanding,
	Probe,
	Session,
} from "../../domain/index.ts";

type Turned = Effect.Effect<PageStanding, NotValid | NoPage>;

class PagingController {
	private readonly surfaces: ChangePersistence;

	private constructor(
		_ledgers: LedgerPersistence,
		surfaces: ChangePersistence,
	) {
		this.surfaces = surfaces;
	}

	static over(
		ledgers: LedgerPersistence,
		surfaces: ChangePersistence,
	): PagingController {
		return new PagingController(ledgers, surfaces);
	}

	page(
		[, session]: readonly [Probe, Session],
		steps: readonly Forward[],
	): Turned {
		return this.surfaces
			.read(session)
			.pipe(Effect.flatMap((surface) => surface.page(steps)));
	}
}

export { PagingController };
