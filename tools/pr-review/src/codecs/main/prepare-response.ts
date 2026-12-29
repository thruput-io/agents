import { resolve } from "node:path";
import { Effect } from "effect";
import type { z } from "zod";
import checkout from "../../../schemas/checkout.json" with { type: "json" };
import { NotValid, type PrepareErrorResponse } from "../../domain/errors.ts";
import type {
	PreparedReview,
	PreparedReviewTarget,
} from "../../domain/prepared-review.ts";
import type {
	PendingThreadsTarget,
	ReviewThreads,
} from "../../domain/review-threads.ts";
import type { Session } from "../../domain/session.ts";
import {
	Prepare200Response,
	PrepareDefaultResponse,
} from "../../generated/client/review-tool.g.ts";
import type {
	ChangedFilesManifestOutput,
	PendingThreadsManifestOutput,
} from "../../generated/domain/domain.g.ts";

const appendPrepared = (
	rows: z.infer<typeof Prepare200Response>[],
	session: Session,
	changed: ChangedFilesManifestOutput,
): PendingThreadsTarget => ({
	acceptPendingThreads: (pending: PendingThreadsManifestOutput): void => {
		rows.push(
			Prepare200Response.encode({
				session: session.directory().format((rawPath) => resolve(rawPath)),
				checkout: session
					.directory()
					.child(checkout.repoDir)
					.format((rawPath) => resolve(rawPath)),
				changedFiles: [...changed.changedFiles],
				threads: [...pending.threads],
			}),
		);
	},
});

const presentPrepared = (
	prepared: PreparedReview,
): Effect.Effect<z.infer<typeof Prepare200Response>, PrepareErrorResponse> => {
	const rows: z.infer<typeof Prepare200Response>[] = [];
	const target: PreparedReviewTarget = {
		acceptPrepared: (
			session: Session,
			changed: ChangedFilesManifestOutput,
			threads: ReviewThreads,
		): void => {
			threads.deliverPendingTo(appendPrepared(rows, session, changed));
		},
	};
	prepared.deliverTo(target);
	return Effect.fromNullishOr(rows[0]).pipe(
		Effect.mapError((): NotValid => NotValid),
	);
};

const failureCode = (
	failure: PrepareErrorResponse,
): z.infer<typeof PrepareDefaultResponse.shape.failure> => {
	const codes = PrepareDefaultResponse.shape.failure.enum;
	const cases = {
		unknownFormat: (): z.infer<typeof PrepareDefaultResponse.shape.failure> =>
			codes.unknownFormat,
		tooLarge: (): z.infer<typeof PrepareDefaultResponse.shape.failure> =>
			codes.tooLarge,
		refused: (): z.infer<typeof PrepareDefaultResponse.shape.failure> =>
			codes.refused,
		hostError: (): z.infer<typeof PrepareDefaultResponse.shape.failure> =>
			codes.hostError,
		notValid: (): z.infer<typeof PrepareDefaultResponse.shape.failure> =>
			codes.notValid,
		workdirFailed: (): z.infer<typeof PrepareDefaultResponse.shape.failure> =>
			codes.workdirFailed,
	};
	return failure.match(cases);
};

const encode = (
	result: Effect.Effect<PreparedReview, PrepareErrorResponse>,
): Effect.Effect<
	z.infer<typeof Prepare200Response>,
	z.infer<typeof PrepareDefaultResponse>
> =>
	result.pipe(
		Effect.flatMap(presentPrepared),
		Effect.mapError((failure: PrepareErrorResponse) => {
			const code = failureCode(failure);
			const causeCases = {
				present: (err: Error): z.infer<typeof PrepareDefaultResponse> =>
					PrepareDefaultResponse.encode({
						failure: code,
						details: err.message,
					}),
				absent: (): z.infer<typeof PrepareDefaultResponse> =>
					PrepareDefaultResponse.encode({ failure: code }),
			};
			return failure.onCause(causeCases);
		}),
	);

export { encode };
