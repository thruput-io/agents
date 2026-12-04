import { Buffer } from "node:buffer";
import { isAbsolute } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { Effect } from "effect";
import storedPlaceSchema from "../../../schemas/stored-place.schema.json" with {
	type: "json",
};
import storedReviewSchema from "../../../schemas/stored-review.schema.json" with {
	type: "json",
};
import { createdDirCodec } from "../../domain/created-dir.ts";
import { NotValid } from "../../domain/not-valid.ts";
import { type Probe, probeCodec } from "../../domain/probe.ts";
import { Session } from "../../domain/session.ts";
import type {
	StoredProbe,
	WorkdirPath,
} from "../../generated/persistence/stored-place.g.ts";
import type { ProbeHandle } from "../../generated/persistence/stored-review.g.ts";

const PROBE = /^(?<name>[^\n]+)\n(?<directory>.+)$/su;

const ajv = new Ajv2020({ strict: false });
addFormats.default(ajv);

const checkDirectory = ajv.compile<WorkdirPath>(
	storedPlaceSchema.$defs.WorkdirPath,
);
const checkProbe = ajv.compile<StoredProbe>(storedPlaceSchema);
const checkHandle = ajv.compile<ProbeHandle>(
	storedReviewSchema.$defs.ProbeHandle,
);

const invalid = (): NotValid => NotValid.create();

const decodeProbeHandle = (raw: ProbeHandle): Effect.Effect<Probe, NotValid> =>
	Effect.succeed(raw).pipe(
		Effect.filterOrFail(checkHandle, invalid),
		Effect.map((handle: ProbeHandle): Probe => probeCodec.decode(handle)),
	);

const encodeProbeHandle = (
	probe: Probe,
): Effect.Effect<ProbeHandle, NotValid> =>
	probeCodec.encode(probe).pipe(Effect.filterOrFail(checkHandle, invalid));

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
			(directory: WorkdirPath): Session =>
				Session.in(createdDirCodec.decode(directory)),
		),
	);

const encodePlaceSession = (
	session: Session,
): Effect.Effect<WorkdirPath, NotValid> =>
	createdDirCodec
		.encode(Session.directoryOf(session))
		.pipe(Effect.filterOrFail(checkDirectory, invalid));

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
		Effect.flatMap((handle: ProbeHandle) =>
			Effect.fromNullishOr(
				PROBE.exec(Buffer.from(handle, "base64url").toString())?.groups,
			).pipe(Effect.mapError(invalid)),
		),
		Effect.map(({ name, directory }) => ({ name, directory })),
		Effect.filterOrFail(checkProbe, invalid),
	);

export {
	decodePlaceSession,
	decodeProbeHandle,
	decodeProbeSession,
	encodePlaceSession,
	encodeProbeHandle,
	encodeProbeSession,
};
