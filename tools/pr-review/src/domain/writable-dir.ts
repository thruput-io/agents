import type { DirectoryPath } from "./directory-path.ts";

class WritableDir {
	private readonly dir: DirectoryPath;

	private constructor(dir: DirectoryPath) {
		this.dir = dir;
		Object.freeze(this);
	}

	static verified(dir: DirectoryPath): WritableDir {
		return new WritableDir(dir);
	}

	path(): DirectoryPath {
		return this.dir;
	}
}

export { WritableDir };
