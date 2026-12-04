import { ProbeFailure } from "./probe-failure.ts";

class NotAssigned extends ProbeFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): NotAssigned {
		return new NotAssigned();
	}
	static is(value: object): value is NotAssigned {
		return value instanceof NotAssigned;
	}
}

export { NotAssigned };
