import { Buffer } from "node:buffer";
import { z } from "zod";
import type { Probe } from "../domain/probe.ts";
import { ProbeToken } from "../generated/domain/probe-token.g.ts";
import { StoredProbe } from "../generated/persistence/stored-probe.g.ts";
import { decodeProbe, encodeProbe } from "./domain-codecs.ts";

const PROBE = /^(?<name>[^\n]+)\n(?<session>[^\n]+)\n(?<directory>.+)$/su;

const DecodeProbeLines = ProbeToken.transform(
	(text: ProbeToken, ctx: z.RefinementCtx): StoredProbe => {
		const groups = PROBE.exec(text)?.groups;

		if (groups === undefined) {
			ctx.issues.push({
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
			ctx.issues.push({
				code: "custom",
				input: text,
				message: "Invalid probe token",
			});
			return z.NEVER;
		}

		return { name, place: { session, directory } };
	},
).pipe(StoredProbe);

const decodeProbeSession = (raw: StoredProbe): Probe => {
	const {
		name,
		place: { session, directory },
	} = StoredProbe.decode(raw);

	return decodeProbe(
		Buffer.from(`${name}\n${session}\n${directory}`).toString("base64url"),
	);
};

const encodeProbeSession = (probe: Probe): StoredProbe =>
	DecodeProbeLines.decode(
		Buffer.from(encodeProbe(probe), "base64url").toString(),
	);

export { decodeProbeSession, encodeProbeSession };
