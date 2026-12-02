import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Effect } from "effect";
import type { SimpleGitOptions } from "simple-git";
import { z } from "zod";
import { CreatedDir } from "../domain/created-dir.ts";
import { Session } from "../domain/session.ts";
import type { TargetUrl } from "../domain/target-url.ts";
import { Workdir } from "../domain/workdir.ts";
import type { WorkdirFailed } from "../domain/workdir-failed.ts";
import { PrepareBody, StatusBody } from "../generated/client/review-tool.g.ts";
import { SessionId } from "../generated/domain/session-id.g.ts";
import { WorkdirPath } from "../generated/domain/workdir-path.g.ts";
import { PlaceText } from "../generated/persistence/place-text.g.ts";
import { StoredPlace } from "../generated/persistence/stored-place.g.ts";
import { decodeTargetUrl } from "./domain-codecs.ts";

const GitCheckout = z.object({
	session: SessionId,
	baseDir: WorkdirPath,
});

type GitCheckout = z.output<typeof GitCheckout>;

const checkoutGitOptionsOf = ({
	baseDir,
}: GitCheckout): Partial<SimpleGitOptions> => ({ baseDir });

const PLACE = /^(?<session>[^\n]+)\n(?<directory>.+)$/su;

const DecodePlaceLines = PlaceText.transform(
	(text: PlaceText, ctx: z.RefinementCtx): StoredPlace => {
		const groups = PLACE.exec(text)?.groups;

		if (groups === undefined) {
			ctx.issues.push({
				code: "custom",
				input: text,
				message: "Invalid session place",
			});
			return z.NEVER;
		}

		const { session, directory } = groups;

		if (session === undefined || directory === undefined) {
			ctx.issues.push({
				code: "custom",
				input: text,
				message: "Invalid session place",
			});
			return z.NEVER;
		}

		return { session, directory };
	},
).pipe(StoredPlace);

type Prepared = z.output<typeof PrepareBody>;
type Asked = z.output<typeof StatusBody>;

interface Preparing {
	readonly url: TargetUrl;
	readonly workdir: Workdir;
}

const decodePlaceSession = (raw: StoredPlace): Session => {
	const { session, directory } = StoredPlace.decode(raw);

	return Session.in(CreatedDir.of({ id: session, path: directory }));
};

const encodePlaceSession = (session: Session): StoredPlace => {
	const { id, path } = CreatedDir.shapeOf(Session.directoryOf(session));

	return StoredPlace.encode({ session: id, directory: path });
};

const REPO = "repo";

const encodeCheckoutSession = (session: Session): GitCheckout => {
	const { id, path } = CreatedDir.shapeOf(Session.directoryOf(session));

	return GitCheckout.encode({ session: id, baseDir: join(path, REPO) });
};

const decodeAskedSession = (raw: Asked): Session => {
	const { session } = StatusBody.decode(raw);

	return decodePlaceSession(
		DecodePlaceLines.decode(Buffer.from(session, "base64url").toString()),
	);
};

const encodeAskedSession = (session: Session): Asked => {
	const { session: id, directory } = encodePlaceSession(session);

	return StatusBody.encode({
		session: Buffer.from(`${id}\n${directory}`).toString("base64url"),
	});
};

const decodeWorkdirSession = (workdir: Workdir): Session => {
	const session = randomUUID();
	const { path } = Workdir.shapeOf(workdir);

	return decodePlaceSession({ session, directory: join(path, session) });
};

const decodePrepare = (
	raw: Prepared,
): Effect.Effect<Preparing, WorkdirFailed> => {
	const { url, workdir } = PrepareBody.decode(raw);
	const targetUrl = decodeTargetUrl(url);

	return Workdir.create({ path: workdir }).pipe(
		Effect.map(
			(created: Workdir): Preparing => ({
				url: targetUrl,
				workdir: created,
			}),
		),
	);
};

export type { GitCheckout, Preparing };
export {
	checkoutGitOptionsOf,
	decodeAskedSession,
	decodePlaceSession,
	decodePrepare,
	decodeWorkdirSession,
	encodeAskedSession,
	encodeCheckoutSession,
	encodePlaceSession,
};
