class CreatedDir {
	readonly path: string;

	private constructor(path: string) {
		this.path = path;
		Object.freeze(this);
	}

	static of(path: string): CreatedDir {
		return new CreatedDir(path);
	}
}

export { CreatedDir };
