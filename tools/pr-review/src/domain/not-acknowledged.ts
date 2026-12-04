import { ProbeFailure } from "./probe-failure.ts";

class NotAcknowledged extends ProbeFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): NotAcknowledged {
		return new NotAcknowledged();
	}
	static is(value: object): value is NotAcknowledged {
		return value instanceof NotAcknowledged;
	}
}

export { NotAcknowledged };
