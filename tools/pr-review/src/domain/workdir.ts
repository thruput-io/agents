import { accessSync, constants, mkdirSync } from "node:fs";
import { Effect } from "effect";
import type { Workdir as WorkdirShape } from "../generated/domain/workdir.g.ts";
import { WorkdirFailed } from "./workdir-failed.ts";

class Workdir {
	private readonly path: WorkdirShape["path"];

	private constructor(shape: WorkdirShape) {
		this.path = shape.path;
		Object.freeze(this);
	}

	static of(shape: WorkdirShape): Workdir {
		return new Workdir(shape);
	}

	static create(shape: WorkdirShape): Effect.Effect<Workdir, WorkdirFailed> {
		return Effect.try({
			try: (): Workdir => {
				mkdirSync(shape.path, { recursive: true });
				accessSync(shape.path, constants.W_OK);

				return new Workdir(shape);
			},
			catch: (): WorkdirFailed => WorkdirFailed.create(),
		});
	}

	static shapeOf(workdir: Workdir): WorkdirShape {
		return { path: workdir.path };
	}
}

export { Workdir };
