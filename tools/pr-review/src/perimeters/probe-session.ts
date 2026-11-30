import { Buffer } from "node:buffer";
import { z } from "zod";
import type { Probe } from "../domain/probe.ts";
import type { Session } from "../domain/session.ts";
import { StoredProbe } from "../generated/perimeters/stored-probe.g.ts";
import { placeOf } from "./session.ts";
import { ProbeCodec } from "./values.ts";

const ProbeLines = z.codec(z.string(), StoredProbe, {
	decode: (text: string): StoredProbe => {
		const [name = "", session = "", directory = ""] = text.split("\n");

		return StoredProbe.parse({ name, place: { session, directory } });
	},
	encode: ({ name, place }: StoredProbe): string =>
		`${name}\n${place.session}\n${place.directory}`,
});

const heldBy = (probe: Probe): StoredProbe =>
	ProbeLines.decode(
		Buffer.from(ProbeCodec.encode(probe), "base64url").toString(),
	);

const probeIn = (session: Session, name: string): Probe =>
	ProbeCodec.decode(
		Buffer.from(ProbeLines.encode({ name, place: placeOf(session) })).toString(
			"base64url",
		),
	);

export { heldBy, probeIn };
