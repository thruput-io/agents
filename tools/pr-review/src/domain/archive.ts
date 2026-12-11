class Archive {
	private readonly bytes: Uint8Array;

	private constructor(bytes: Uint8Array) {
		this.bytes = bytes;
		Object.freeze(this);
	}

	static of(bytes: Uint8Array): Archive {
		return new Archive(bytes);
	}

	readBytes<Result>(read: (bytes: Uint8Array) => Result): Result {
		return read(this.bytes);
	}
}

export { Archive };
