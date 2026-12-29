import type { Effect } from "effect";
import type {
	ContextReader,
	FullContext,
	NotValid,
	Session,
} from "../../domain/index.ts";

class ContextController {
	private readonly contexts: ContextReader;

	private constructor(contexts: ContextReader) {
		this.contexts = contexts;
		Object.freeze(this);
	}

	static over(contexts: ContextReader): ContextController {
		return new ContextController(contexts);
	}

	context(session: Session): Effect.Effect<FullContext, NotValid> {
		return this.contexts.read(session);
	}
}

export { ContextController };
