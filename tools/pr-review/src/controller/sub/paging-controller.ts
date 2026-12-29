import { Effect } from "effect";
import type {
	ChangePersistence,
	Forward,
	NoPage,
	NotValid,
	PageStanding,
	Session,
} from "../../domain/index.ts";

type Turned = Effect.Effect<PageStanding, NotValid | NoPage>;

class PagingController {
	private readonly surfaces: ChangePersistence;

	private constructor(surfaces: ChangePersistence) {
		this.surfaces = surfaces;
	}

	static over(surfaces: ChangePersistence): PagingController {
		return new PagingController(surfaces);
	}

	page(session: Session, steps: readonly Forward[]): Turned {
		return this.surfaces
			.read(session)
			.pipe(Effect.flatMap((surface) => surface.page(steps)));
	}
}

export { PagingController };
