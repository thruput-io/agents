import type { z } from "zod";
import { HostError } from "../domain/host-error.ts";
import type { Post } from "../domain/post.ts";
import { Posted } from "../domain/posted.ts";
import type { ReviewStatus } from "../domain/review-status.ts";
import type { Rule } from "../domain/rule.ts";
import type { Session } from "../domain/session.ts";
import { Prepare200Response } from "../generated/codecs/review-tool.g.ts";
import type { RuleId } from "../generated/domain/rule-id.g.ts";
import { encodeRule } from "./domain-codecs.ts";
import { encodeAskedSession } from "./session.ts";

type Status = z.infer<typeof Prepare200Response>;

interface SessionStatus {
	readonly session: Session;
	readonly status: ReviewStatus;
}

const isPosted = (post: Post): post is Posted => post instanceof Posted;
const isHostError = (post: Post): post is HostError =>
	post instanceof HostError;

const encodeStatusAnswer = ({ session, status }: SessionStatus): Status =>
	Prepare200Response.encode({
		...encodeAskedSession(session),
		remaining: status.remaining().map((rule: Rule): RuleId => encodeRule(rule)),
		posted: status.posts().some(isPosted),
		postFailed: status.posts().some(isHostError),
	});

export type { Status };
export { encodeStatusAnswer };
