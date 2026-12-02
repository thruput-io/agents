import type { CreatedDir } from "./created-dir.ts";

class Session {
	private readonly directory: CreatedDir;

	private constructor(directory: CreatedDir) {
		this.directory = directory;
		Object.freeze(this);
	}

	static in(directory: CreatedDir): Session {
		return new Session(directory);
	}

	static directoryOf(session: Session): CreatedDir {
		return session.directory;
	}
}

export { Session };
