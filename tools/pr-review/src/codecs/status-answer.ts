import { Match } from "effect";
import { z } from "zod";
import { HostError } from "../domain/host-error.ts";
import type { Post } from "../domain/post.ts";
import { Posted } from "../domain/posted.ts";
import { ReviewStatus } from "../domain/review-status.ts";
import type { Rule } from "../domain/rule.ts";
import type { Session } from "../domain/session.ts";
import { Prepare200Response } from "../generated/codecs/review-tool.g.ts";
import type { RuleId } from "../generated/domain/rule-id.g.ts";
import { RuleCodec } from "./domain-codecs.ts";
import { AskedSessionCodec } from "./session.ts";

type Status = z.infer<typeof Prepare200Response>;

interface SessionStatus {
	readonly session: Session;
	readonly status: ReviewStatus;
}

const isPosted = (post: Post): post is Posted => post instanceof Posted;
const isHostError = (post: Post): post is HostError =>
	post instanceof HostError;

const whenTrue = (flag: Status["posted"], post: Post): readonly Post[] =>
	Match.value(flag).pipe(
		Match.when(true, (): readonly Post[] => [post]),
		Match.when(false, (): readonly Post[] => []),
		Match.exhaustive,
	);

const postsFrom = ({ posted, postFailed }: Status): readonly Post[] => [
	...whenTrue(posted, Posted.create()),
	...whenTrue(postFailed, HostError.create()),
];

const StatusAnswerCodec = z.codec(
	Prepare200Response,
	z.custom<SessionStatus>(),
	{
		decode: (status: Status): SessionStatus => ({
			session: AskedSessionCodec.decode({ session: status.session }),
			status: ReviewStatus.of(
				status.remaining.map((id: RuleId): Rule => RuleCodec.decode(id)),
				postsFrom(status),
			),
		}),
		encode: ({ session, status }: SessionStatus): Status => ({
			...AskedSessionCodec.encode(session),
			remaining: status
				.remaining()
				.map((rule: Rule): RuleId => RuleCodec.encode(rule)),
			posted: status.posts().some(isPosted),
			postFailed: status.posts().some(isHostError),
		}),
	},
);

export type { Status };
export { StatusAnswerCodec };
