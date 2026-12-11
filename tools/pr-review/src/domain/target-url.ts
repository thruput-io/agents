class TargetUrl {
	private readonly value: string;

	private constructor(address: string) {
		this.value = address;
		Object.freeze(this);
	}

	static of(address: string): TargetUrl {
		return new TargetUrl(address);
	}

	address(): string {
		return this.value;
	}
}

export { TargetUrl };
