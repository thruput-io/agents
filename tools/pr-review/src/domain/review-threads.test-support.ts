import type {
	PendingThreadRecordOutput,
	ThreadManifestOutput,
} from "../generated/domain/domain.g.ts";
import { ReviewThreads } from "./review-threads.ts";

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

const sampleOpenRecord: PendingThreadRecordOutput = {
	status: "open",
	id: "t-1",
	ruleId: "No silent catch",
	anchor: { file: "src/a.ts", line: 1 },
	revisit: "firstRevisit",
	comments: [{ author: "reviewer", body: "Catch" }],
};

const sampleOpenThreads: ReviewThreads = ReviewThreads.of({
	threads: [sampleOpenRecord],
});

export { manifestsOf, sampleOpenRecord, sampleOpenThreads };
