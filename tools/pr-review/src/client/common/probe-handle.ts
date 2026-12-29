class ProbeHandle {
	private readonly raw: string;

	private constructor(raw: string) {
		this.raw = raw;
		Object.freeze(this);
	}

	static from(raw: string): ProbeHandle {
		return new ProbeHandle(raw);
	}

	toArg(): string {
		return this.raw;
	}
}

export { ProbeHandle };
