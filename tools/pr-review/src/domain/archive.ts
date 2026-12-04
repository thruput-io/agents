class Archive {
	private readonly heldBytes: Uint8Array;

	private constructor(bytes: Uint8Array) {
		this.heldBytes = bytes;
		Object.freeze(this);
	}

	static of(bytes: Uint8Array): Archive {
		return new Archive(bytes);
	}

	readBytes<Result>(read: (bytes: Uint8Array) => Result): Result {
		return read(this.heldBytes);
	}
}

export { Archive };
