import { ProbeFailure } from "./probe-failure.ts";

class NotDefined extends ProbeFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): NotDefined {
		return new NotDefined();
	}
	static is(value: object): value is NotDefined {
		return value instanceof NotDefined;
	}
}

export { NotDefined };
