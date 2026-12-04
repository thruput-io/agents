import { ProbeFailure } from "./probe-failure.ts";

class NoPage extends ProbeFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): NoPage {
		return new NoPage();
	}
	static is(value: object): value is NoPage {
		return value instanceof NoPage;
	}
}

export { NoPage };
