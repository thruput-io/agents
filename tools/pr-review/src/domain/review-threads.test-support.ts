import { Effect } from "effect";
import type {
	PendingThreadRecordOutput,
	ThreadIdOutput,
	ThreadManifestOutput,
} from "../generated/domain/domain.g.ts";
import type { HostError } from "./errors.ts";
import { ReviewThreads } from "./review-threads.ts";
import type {
	ThreadOperation,
	ThreadOperationPort,
} from "./thread-operation.ts";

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

const sampleClosedFirst: PendingThreadRecordOutput = {
	status: "authorClosed",
	id: "t-closed-1",
	ruleId: "Private constructor",
	anchor: { file: "src/b.ts" },
	revisit: "firstRevisit",
	comments: [{ author: "author", body: "Tracked in #42" }],
};

const sampleClosedCapped: PendingThreadRecordOutput = {
	status: "authorClosed",
	id: "t-capped",
	ruleId: "No mutators",
	anchor: { file: "src/c.ts" },
	revisit: "reopenCapped",
	comments: [{ author: "author", body: "Still disagree" }],
};

const sampleOpenThreads: ReviewThreads = ReviewThreads.of({
	threads: [sampleOpenRecord],
});

const pushEvent =
	(events: ThreadIdOutput[], label: ThreadIdOutput, op: ThreadOperation) =>
	(value: ThreadIdOutput): Effect.Effect<ThreadOperation> =>
		Effect.sync(() => {
			events.push(`${label}:${value}`);
			return op;
		});

const recordingThreadPort = (
	events: ThreadIdOutput[],
): ThreadOperationPort => ({
	applyThreadOperation: (
		op: ThreadOperation,
	): Effect.Effect<ThreadOperation, HostError> =>
		op.executeOn({
			resolveThread: pushEvent(events, "resolve", op),
			reopenThread: pushEvent(events, "reopen", op),
			verifyLink: pushEvent(events, "verify", op),
		}),
});

export {
	manifestsOf,
	recordingThreadPort,
	sampleClosedCapped,
	sampleClosedFirst,
	sampleOpenRecord,
	sampleOpenThreads,
};
