import { z } from "zod";
import { Change } from "../domain/change.ts";
import { Page } from "../domain/page.ts";
import { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { instanceOf } from "./domain-codecs.ts";

const ChangeParts = z.object({
	url: instanceOf(TargetUrl),
	session: instanceOf(Session),
	pages: z.array(instanceOf(Page)).readonly(),
});

type ChangeParts = z.output<typeof ChangeParts>;

const ChangeCodec = z.codec(ChangeParts, instanceOf(Change), {
	decode: ({ url, session, pages }: ChangeParts): Change =>
		Change.of(url, session, pages),
	encode: (change: Change): ChangeParts =>
		change.started(
			(
				url: TargetUrl,
				session: Session,
				pages: readonly Page[],
			): ChangeParts => ({
				url,
				session,
				pages,
			}),
		),
});

export { ChangeCodec };
