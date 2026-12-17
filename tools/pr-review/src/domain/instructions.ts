import type { ProbeId, ProbeSurface } from "../generated/domain/domain.g.ts";
import type { DirectoryPath } from "./directory-path.ts";

type Target = readonly [ProbeId, DirectoryPath, ProbeSurface];

class Instructions {
	private readonly workflowSteps: readonly string[];
	private readonly taskContext: string;
	private readonly usageLines: readonly string[];
	private readonly requestText: string;
	private readonly target: Target | undefined;

	private constructor(
		[workflowSteps, taskContext, usageLines, requestText]: readonly [
			readonly string[],
			string,
			readonly string[],
			string,
		],
		target: Target | undefined,
	) {
		this.workflowSteps = Object.freeze([...workflowSteps]);
		this.taskContext = taskContext;
		this.usageLines = Object.freeze([...usageLines]);
		this.requestText = requestText;
		this.target = target;
		Object.freeze(this);
	}

	static of(
		parts: readonly [readonly string[], string, readonly string[], string],
	): Instructions {
		return new Instructions(parts, undefined);
	}

	static bound(
		parts: readonly [readonly string[], string, readonly string[], string],
		target: Target,
	): Instructions {
		return new Instructions(parts, target);
	}

	workflow(): readonly string[] {
		return this.workflowSteps;
	}

	context(): string {
		return this.taskContext;
	}

	usage(): readonly string[] {
		return this.usageLines;
	}

	request(): string {
		return this.requestText;
	}

	onTarget<Result>(
		whenBound: (target: Target) => Result,
		whenPlain: () => Result,
	): Result {
		if (this.target === undefined) {
			return whenPlain();
		}
		return whenBound(this.target);
	}
}

export { Instructions };
