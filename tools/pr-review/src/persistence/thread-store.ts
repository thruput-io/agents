import { Effect } from "effect";
import { parse as parseYaml, stringify } from "yaml";
import checkout from "../../schemas/checkout.json" with { type: "json" };
import { NotValid } from "../domain/errors.ts";
import type { PackagedChange } from "../domain/packaged-change.ts";
import type { ThreadPersistence } from "../domain/persistance.ts";
import { ReviewThreads } from "../domain/review-threads.ts";
import type { Session } from "../domain/session.ts";
import {
	ThreadManifest,
	type ThreadManifestOutput,
} from "../generated/domain/domain.g.ts";
import { readSessionPayload, writeAtomicPayload } from "./session-yaml.ts";

const persistThreadManifest = async (
	session: Session,
	manifest: ThreadManifest,
): Promise<ThreadManifestOutput> => {
	const validated = ThreadManifest.decode(manifest);
	const dir = session.directory();
	await writeAtomicPayload(
		dir.child(checkout.threadsFile),
		dir.child(checkout.threadsTmpFile),
		new Response(stringify(validated)),
	);
	return validated;
};

const saveReviewThreads = async (
	session: Session,
	threads: ReviewThreads,
): Promise<ReviewThreads> => {
	const manifests: ThreadManifestOutput[] = [];
	const target = {
		acceptThreads: (manifest: ThreadManifestOutput): void => {
			manifests.push(manifest);
		},
	};
	threads.deliverTo(target);
	const records = manifests.flatMap((entry) => entry.threads);
	return ReviewThreads.of(
		await persistThreadManifest(session, { threads: records }),
	);
};

const initializeThreads = async (
	session: Session,
	change: PackagedChange,
): Promise<void> => {
	const batches: ReviewThreads[] = [];
	const target = {
		acceptReviewThreads: (threads: ReviewThreads): void => {
			batches.push(threads);
		},
	};
	change.deliverThreadsTo(target);
	await Promise.all(
		batches.map((threads) => saveReviewThreads(session, threads)),
	);
};

const readThreadManifest = async (
	session: Session,
): Promise<ThreadManifestOutput> => {
	const payload = await readSessionPayload(
		session.directory().child(checkout.threadsFile),
	);
	return ThreadManifest.decode(parseYaml(await payload.text()));
};

const readReviewThreads = async (session: Session): Promise<ReviewThreads> =>
	ReviewThreads.of(await readThreadManifest(session));

const threadStore: ThreadPersistence = {
	read: (session: Session): Effect.Effect<ReviewThreads, NotValid> =>
		Effect.tryPromise(() => readReviewThreads(session)).pipe(
			Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		),
	write: (
		session: Session,
		threads: ReviewThreads,
	): Effect.Effect<ReviewThreads, NotValid> =>
		Effect.tryPromise(() => saveReviewThreads(session, threads)).pipe(
			Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		),
};

export { initializeThreads, readReviewThreads, threadStore };
