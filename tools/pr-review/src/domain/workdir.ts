class Workdir {
	readonly path: string;

	private constructor(path: string) {
		this.path = path;
		Object.freeze(this);
	}

	static of(path: string): Workdir {
		return new Workdir(path);
	}
}

export { Workdir };
