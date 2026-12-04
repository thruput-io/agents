class TargetUrl {
	readonly address: string;

	private constructor(address: string) {
		this.address = address;
		Object.freeze(this);
	}

	static of(address: string): TargetUrl {
		return new TargetUrl(address);
	}
}

export { TargetUrl };
