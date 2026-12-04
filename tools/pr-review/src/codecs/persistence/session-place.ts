import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { isAbsolute, join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { Effect } from "effect";
import subContract from "../../../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import storedPlaceSchema from "../../../schemas/stored-place.schema.json" with {
	type: "json",
};
import { Archive } from "../../domain/archive.ts";
import { Change } from "../../domain/change.ts";
import { CreatedDir } from "../../domain/created-dir.ts";
import { HostError } from "../../domain/host-error.ts";
import { NotValid } from "../../domain/not-valid.ts";
import { Page } from "../../domain/page.ts";
import { Probe } from "../../domain/probe.ts";
import { Session } from "../../domain/session.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type { Workdir } from "../../domain/workdir.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import type {
	StoredProbe,
	WorkdirPath,
} from "../../generated/persistence/stored-place.g.ts";
import type { StoredRecording } from "../../generated/persistence/stored-review.g.ts";

const PROBE = /^(?<name>[^\n]+)\n(?<directory>.+)$/su;

const ajv = new Ajv2020();
addFormats.default(ajv);

const checkDirectory = ajv.compile<WorkdirPath>(
	storedPlaceSchema.$defs.WorkdirPath,
);
const checkProbe = ajv.compile<StoredProbe>(storedPlaceSchema);
const checkHandle = ajv.compile<StoredRecording["probe"]>(
	subContract.components.schemas.ProbeHandle,
);

const invalid = (): NotValid => NotValid.create();

const decodeProbeHandle = (
	raw: StoredRecording["probe"],
): Effect.Effect<Probe, NotValid> =>
	Effect.succeed(raw).pipe(
		Effect.filterOrFail(checkHandle, invalid),
		Effect.map((handle: StoredRecording["probe"]): Probe => Probe.of(handle)),
	);

const encodeProbeHandle = (
	probe: Probe,
): Effect.Effect<StoredRecording["probe"], NotValid> =>
	Effect.succeed(probe.handle).pipe(Effect.filterOrFail(checkHandle, invalid));

const decodePlaceSession = (
	raw: WorkdirPath,
): Effect.Effect<Session, NotValid> =>
	Effect.succeed(raw).pipe(
		Effect.filterOrFail(checkDirectory, invalid),
		Effect.filterOrFail(
			(directory: WorkdirPath) => isAbsolute(directory),
			invalid,
		),
		Effect.map(
			(directory: WorkdirPath): Session => Session.in(CreatedDir.of(directory)),
		),
	);

const encodePlaceSession = (
	session: Session,
): Effect.Effect<WorkdirPath, NotValid> =>
	Effect.succeed(Session.directoryOf(session).path).pipe(
		Effect.filterOrFail(checkDirectory, invalid),
	);

const decodeProbeSession = (raw: StoredProbe): Effect.Effect<Probe, NotValid> =>
	Effect.succeed(raw).pipe(
		Effect.filterOrFail(checkProbe, invalid),
		Effect.flatMap(({ name, directory }: StoredProbe) =>
			decodeProbeHandle(
				Buffer.from(`${name}\n${directory}`).toString("base64url"),
			),
		),
	);

const encodeProbeSession = (
	probe: Probe,
): Effect.Effect<StoredProbe, NotValid> =>
	encodeProbeHandle(probe).pipe(
		Effect.flatMap((handle: StoredRecording["probe"]) =>
			Effect.fromNullishOr(
				PROBE.exec(Buffer.from(handle, "base64url").toString())?.groups,
			).pipe(Effect.mapError(invalid)),
		),
		Effect.map(({ name, directory }) => ({ name, directory })),
		Effect.filterOrFail(checkProbe, invalid),
	);

const decodeWorkdirSession = (
	workdir: Workdir,
): Effect.Effect<Session, WorkdirFailed> =>
	Effect.succeed(Session.in(CreatedDir.of(join(workdir.path, randomUUID()))));

const encodeSessionDir = (
	session: Session,
): Effect.Effect<WorkdirPath, WorkdirFailed> =>
	Effect.succeed(Session.directoryOf(session).path);

const encodeCheckoutDir = (
	session: Session,
): Effect.Effect<WorkdirPath, WorkdirFailed> =>
	Effect.succeed(join(Session.directoryOf(session).path, "repo"));

const decodeArchive = (bytes: Uint8Array): Archive => Archive.of(bytes);

const decodePage = (raw: string): Effect.Effect<Page, NotValid> => {
	if (raw.length === 0) {
		return Effect.fail(NotValid.create());
	}

	return Effect.succeed(Page.of(raw));
};

const decodeChange = (
	url: TargetUrl,
	session: Session,
	pages: readonly Page[],
): Change => Change.of(url, session, pages);

const hostError = (): HostError => HostError.create();
const workdirFailed = (): WorkdirFailed => WorkdirFailed.create();

export {
	decodeArchive,
	decodeChange,
	decodePage,
	decodePlaceSession,
	decodeProbeHandle,
	decodeProbeSession,
	decodeWorkdirSession,
	encodeCheckoutDir,
	encodePlaceSession,
	encodeProbeHandle,
	encodeProbeSession,
	encodeSessionDir,
	hostError,
	workdirFailed,
};
