import { EOL } from "node:os";
import type { Writable } from "node:stream";
import { Effect } from "effect";
import {
	decode,
	encode,
	type GitTargetUrl,
} from "../../codecs/adapters/git-address.ts";
import type {
	Description,
	Host,
	HostError,
	NotReviewable,
	PackagedChange,
	Review,
	RuleId,
	Session,
	TargetUrl,
	ThreadOperation,
	UnknownFormat,
	ValidAnchor,
	VerdictTarget,
} from "../../domain/index.ts";
import type { LineTarget } from "../shared/review-templates.ts";

interface GitClient {
	readonly checkRepo: (
		target: GitTargetUrl,
	) => Effect.Effect<GitTargetUrl, Error>;
	readonly zipBase: (target: GitTargetUrl) => Effect.Effect<Uint8Array, Error>;
	readonly zipHead: (target: GitTargetUrl) => Effect.Effect<Uint8Array, Error>;
}

class GitHost implements Host {
	private readonly client: GitClient;
	private readonly output: Writable;
	private readonly parseAddress: typeof encode;
	private readonly refuseThread: (
		operation: ThreadOperation,
	) => Effect.Effect<ThreadOperation, HostError>;

	private constructor(client: GitClient, output: Writable) {
		this.client = client;
		this.output = output;
		this.parseAddress = encode;
		this.refuseThread = (
			operation: ThreadOperation,
		): Effect.Effect<ThreadOperation, HostError> => operation.unsupported();
		Object.freeze(this);
	}

	static create(client: GitClient, output: Writable): GitHost {
		return new GitHost(client, output);
	}

	private static serializeAnchor(anchor: ValidAnchor): object {
		const { classify } = anchor;
		return classify({
			file: (fa: {
				readonly format: (
					render: (a: Pick<LineTarget, "file">) => object,
				) => object;
			}): object => fa.format((a) => Object.freeze({ file: a.file })),
			line: (la: {
				readonly format: (render: (a: LineTarget) => object) => object;
			}): object =>
				la.format((a) => Object.freeze({ file: a.file, line: a.line })),
		});
	}

	private static violationRow(
		ruleId: RuleId,
		anchor: ValidAnchor,
		description: Description,
	): object {
		return ruleId.format((id) =>
			description.format((desc) =>
				Object.freeze({
					ruleId: id,
					type: "violation",
					anchor: GitHost.serializeAnchor(anchor),
					description: desc,
				}),
			),
		);
	}

	private static serializeReview(review: Review): readonly object[] {
		const serialized: object[] = [];
		const recorder: VerdictTarget = {
			clean: (ruleId: RuleId): void => {
				serialized.push(
					ruleId.format((id) => Object.freeze({ ruleId: id, type: "clean" })),
				);
			},
			notApplicable: (ruleId: RuleId): void => {
				serialized.push(
					ruleId.format((id) =>
						Object.freeze({ ruleId: id, type: "notApplicable" }),
					),
				);
			},
			violation: (
				ruleId: RuleId,
				anchor: ValidAnchor,
				description: Description,
			): void => {
				serialized.push(GitHost.violationRow(ruleId, anchor, description));
			},
		};
		for (const verdict of review.verdicts()) {
			verdict.deliverTo(recorder);
		}
		return serialized;
	}

	private fetchPackagedChange(
		target: GitTargetUrl,
	): Effect.Effect<PackagedChange, NotReviewable> {
		return target
			.verifiedBy(this.client.checkRepo(target))
			.pipe(
				Effect.flatMap((verified) =>
					verified.toPackagedChange(
						this.client.zipBase(verified),
						this.client.zipHead(verified),
					),
				),
			);
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return Effect.flatMap(this.parseAddress(url), (target) =>
			this.fetchPackagedChange(target),
		);
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		const serializeReview = (item: Review): readonly object[] =>
			GitHost.serializeReview(item);
		return decode(
			this.parseAddress(session.targetUrl()).pipe(
				Effect.map((): Review => {
					this.output.write(JSON.stringify(serializeReview(review)) + EOL);
					return review;
				}),
			),
		);
	}

	canHandle(url: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> {
		return Effect.as(this.parseAddress(url), url);
	}

	applyThreadOperation(
		operation: ThreadOperation,
	): Effect.Effect<ThreadOperation, HostError> {
		return this.refuseThread(operation);
	}
}

Object.freeze(GitHost);

export { GitHost };
