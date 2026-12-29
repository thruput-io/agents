import type { ThreadManifestOutput } from "../generated/domain/domain.g.ts";
import type { ReviewThreads } from "./review-threads.ts";

const manifestsOf = (
	threads: ReviewThreads,
): readonly ThreadManifestOutput[] => {
	const out: ThreadManifestOutput[] = [];
	threads.deliverTo({
		acceptThreads: (manifest: ThreadManifestOutput): void => {
			out.push(manifest);
		},
	});
	return out;
};

export { manifestsOf };
