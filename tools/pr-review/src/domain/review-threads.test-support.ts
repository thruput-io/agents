import { Effect } from "effect";
import type {
	PendingThreadRecordOutput,
	ThreadIdOutput,
	ThreadManifestOutput,
} from "../generated/domain/domain.g.ts";
import type { HostError } from "./errors.ts";
import { ReviewThreads } from "./review-threads.ts";
import {
	ThreadOperation,
	type ThreadOperationPort,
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

const sentinelOperation: ThreadOperation = ThreadOperation.none();

const pushEvent =
	(events: ThreadIdOutput[], label: ThreadIdOutput) =>
	(value: ThreadIdOutput): Effect.Effect<ThreadOperation> =>
		Effect.sync(() => {
			events.push(`${label}:${value}`);
			return sentinelOperation;
		});

type ThreadHandler = Parameters<ThreadOperation["executeOn"]>[0];
type TargetArgument = Parameters<ThreadHandler["resolveThread"]>[0];
type LinkArgument = Parameters<ThreadHandler["verifyLink"]>[0];
type HandlerEffect = Effect.Effect<ThreadOperation, HostError>;

const recordingHandler = (
	events: ThreadIdOutput[],
	frozenFlags: boolean[],
): ThreadHandler => ({
	resolveThread: (target: TargetArgument): HandlerEffect => {
		frozenFlags.push(Object.isFrozen(target));
		return target.deliverTarget({ accept: pushEvent(events, "resolve") });
	},
	reopenThread: (target: TargetArgument): HandlerEffect => {
		frozenFlags.push(Object.isFrozen(target));
		return target.deliverTarget({ accept: pushEvent(events, "reopen") });
	},
	verifyLink: (link: LinkArgument): HandlerEffect => {
		frozenFlags.push(Object.isFrozen(link));
		return link.deliverLink({ accept: pushEvent(events, "verify") });
	},
});

const recordingThreadPort = (
	events: ThreadIdOutput[],
): ThreadOperationPort => ({
	applyThreadOperation: (operation: ThreadOperation): HandlerEffect =>
		operation.executeOn(recordingHandler(events, [])),
});

export {
	manifestsOf,
	recordingHandler,
	recordingThreadPort,
	sampleClosedCapped,
	sampleClosedFirst,
	sampleOpenRecord,
	sampleOpenThreads,
	sentinelOperation,
};
