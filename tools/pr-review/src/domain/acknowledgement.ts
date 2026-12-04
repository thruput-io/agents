class Acknowledgement {
	private constructor() {
		Object.freeze(this);
	}

	static create(): Acknowledgement {
		return new Acknowledgement();
	}
}

export { Acknowledgement };
