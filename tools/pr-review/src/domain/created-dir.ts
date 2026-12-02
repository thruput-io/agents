import type { CreatedDir as CreatedDirShape } from "../generated/domain/created-dir.g.ts";

class CreatedDir {
	private readonly id: CreatedDirShape["id"];
	private readonly path: CreatedDirShape["path"];

	private constructor(shape: CreatedDirShape) {
		this.id = shape.id;
		this.path = shape.path;
		Object.freeze(this);
	}

	static of(shape: CreatedDirShape): CreatedDir {
		return new CreatedDir(shape);
	}

	static shapeOf(dir: CreatedDir): CreatedDirShape {
		return { id: dir.id, path: dir.path };
	}
}

export { CreatedDir };
