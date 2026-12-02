import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { Effect } from "effect";
import type { SimpleGitOptions } from "simple-git";
import { z } from "zod";
import { CreatedDir } from "../domain/created-dir.ts";
import { Session } from "../domain/session.ts";
import type { TargetUrl } from "../domain/target-url.ts";
import { Workdir } from "../domain/workdir.ts";
import type { WorkdirFailed } from "../domain/workdir-failed.ts";
import { PlaceText } from "../generated/codecs/place-text.g.ts";
import { PrepareBody, StatusBody } from "../generated/codecs/review-tool.g.ts";
import { StoredPlace } from "../generated/codecs/stored-place.g.ts";
import { SessionId } from "../generated/domain/session-id.g.ts";
import { WorkdirPath } from "../generated/domain/workdir-path.g.ts";
import { instanceOf, TargetUrlCodec } from "./domain-codecs.ts";

const GitCheckout = z.object({
	session: SessionId,
	baseDir: WorkdirPath,
});

type GitCheckout = z.output<typeof GitCheckout>;

const checkoutGitOptionsOf = ({
	baseDir,
}: GitCheckout): Partial<SimpleGitOptions> => ({ baseDir });

const PLACE = /^(?<session>[^\n]+)\n(?<directory>.+)$/su;

const PlaceLines = z.codec(PlaceText, StoredPlace, {
	decode: (text: PlaceText, payload: z.core.ParsePayload): StoredPlace => {
		const groups = PLACE.exec(text)?.groups;

		if (groups === undefined) {
			payload.issues.push({
				code: "custom",
				input: text,
				message: "Invalid session place",
			});
			return z.NEVER;
		}

		const { session, directory } = groups;

		if (session === undefined || directory === undefined) {
			payload.issues.push({
				code: "custom",
				input: text,
				message: "Invalid session place",
			});
			return z.NEVER;
		}

		return { session, directory };
	},
	encode: ({ session, directory }: StoredPlace): PlaceText =>
		`${session}\n${directory}`,
});

type Prepared = z.output<typeof PrepareBody>;
type Asked = z.output<typeof StatusBody>;

interface Preparing {
	readonly url: TargetUrl;
	readonly workdir: Workdir;
}

const PlaceSessionCodec = z.codec(StoredPlace, instanceOf(Session), {
	decode: ({ session, directory }: StoredPlace): Session =>
		Session.in(CreatedDir.of({ id: session, path: directory })),
	encode: (session: Session): StoredPlace => {
		const { id, path } = CreatedDir.shapeOf(Session.directoryOf(session));

		return { session: id, directory: path };
	},
});

const REPO = "repo";

const CheckoutSessionCodec = z.codec(GitCheckout, instanceOf(Session), {
	decode: ({ session, baseDir }: GitCheckout): Session =>
		Session.in(CreatedDir.of({ id: session, path: dirname(baseDir) })),
	encode: (session: Session): GitCheckout => {
		const { id, path } = CreatedDir.shapeOf(Session.directoryOf(session));

		return { session: id, baseDir: join(path, REPO) };
	},
});

const AskedPlaceCodec = z.codec(StatusBody, StoredPlace, {
	decode: ({ session }: Asked): StoredPlace =>
		PlaceLines.decode(Buffer.from(session, "base64url").toString()),
	encode: (place: StoredPlace): Asked => ({
		session: Buffer.from(PlaceLines.encode(place)).toString("base64url"),
	}),
});

const AskedSessionCodec = AskedPlaceCodec.pipe(PlaceSessionCodec);

const WorkdirPlaceCodec = z.codec(instanceOf(Workdir), StoredPlace, {
	decode: (workdir: Workdir): StoredPlace => {
		const session = randomUUID();
		const { path } = Workdir.shapeOf(workdir);

		return { session, directory: join(path, session) };
	},
	encode: ({ directory }: StoredPlace): Workdir =>
		Workdir.of({ path: dirname(directory) }),
});

const WorkdirSessionCodec = WorkdirPlaceCodec.pipe(PlaceSessionCodec);

const PrepareCodec = z.codec(
	PrepareBody,
	z.custom<Effect.Effect<Preparing, WorkdirFailed>>(),
	{
		decode: ({
			url,
			workdir,
		}: Prepared): Effect.Effect<Preparing, WorkdirFailed> => {
			const targetUrl = TargetUrlCodec.decode(url);

			return Workdir.create({ path: workdir }).pipe(
				Effect.map(
					(created: Workdir): Preparing => ({
						url: targetUrl,
						workdir: created,
					}),
				),
			);
		},
		encode: (preparing: Effect.Effect<Preparing, WorkdirFailed>): Prepared => {
			const { url, workdir } = Effect.runSync(preparing);

			return {
				url: TargetUrlCodec.encode(url),
				workdir: Workdir.shapeOf(workdir).path,
			};
		},
	},
);

export type { GitCheckout, Preparing };
export {
	AskedSessionCodec,
	CheckoutSessionCodec,
	checkoutGitOptionsOf,
	PlaceSessionCodec,
	PrepareCodec,
	WorkdirSessionCodec,
};
