import { Buffer } from "node:buffer";
import { z } from "zod";
import { Probe } from "../domain/probe.ts";
import { ProbeToken } from "../generated/domain/probe-token.g.ts";
import { StoredProbe } from "../generated/persistence/stored-probe.g.ts";
import { instanceOf, ProbeCodec } from "./domain-codecs.ts";

const PROBE = /^(?<name>[^\n]+)\n(?<session>[^\n]+)\n(?<directory>.+)$/su;

const ProbeLines = z.codec(ProbeToken, StoredProbe, {
	decode: (text: ProbeToken, payload: z.core.ParsePayload): StoredProbe => {
		const groups = PROBE.exec(text)?.groups;

		if (groups === undefined) {
			payload.issues.push({
				code: "custom",
				input: text,
				message: "Invalid probe token",
			});
			return z.NEVER;
		}

		const { name, session, directory } = groups;

		if (
			name === undefined ||
			session === undefined ||
			directory === undefined
		) {
			payload.issues.push({
				code: "custom",
				input: text,
				message: "Invalid probe token",
			});
			return z.NEVER;
		}

		return { name, place: { session, directory } };
	},
	encode: ({ name, place: { session, directory } }: StoredProbe): ProbeToken =>
		`${name}\n${session}\n${directory}`,
});

const ProbeTokenCodec = z.codec(StoredProbe, instanceOf(Probe), {
	decode: (stored: StoredProbe): Probe =>
		ProbeCodec.decode(
			Buffer.from(ProbeLines.encode(stored)).toString("base64url"),
		),
	encode: (probe: Probe): StoredProbe =>
		ProbeLines.decode(
			Buffer.from(ProbeCodec.encode(probe), "base64url").toString(),
		),
});

export { ProbeTokenCodec as ProbeSessionCodec };
