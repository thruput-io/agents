import { z } from "zod";
import { TargetUrl } from "../domain/target-url.ts";
import { GitAddress } from "../generated/adapters/git/git-address.g.ts";
import { instanceOf, TargetUrlCodec } from "./domain-codecs.ts";

const RANGE = /^(?<remote>.+)@(?<base>[^.]+(?:\.[^.]+)*)\.\.(?<head>[^.].*)$/u;

const GitAddressCodec = z.codec(GitAddress, instanceOf(TargetUrl), {
	decode: ({ remote, base, head }: GitAddress): TargetUrl =>
		TargetUrlCodec.decode(`${remote}@${base}..${head}`),
	encode: (url: TargetUrl, payload: z.core.ParsePayload): GitAddress => {
		const groups = RANGE.exec(TargetUrlCodec.encode(url))?.groups;

		if (groups === undefined) {
			payload.issues.push({
				code: "custom",
				input: url,
				message: "Invalid git address",
			});
			return z.NEVER;
		}

		const { remote, base, head } = groups;

		if (remote === undefined || base === undefined || head === undefined) {
			payload.issues.push({
				code: "custom",
				input: url,
				message: "Invalid git address",
			});
			return z.NEVER;
		}

		return { remote, base, head };
	},
});

export type { GitAddress } from "../generated/adapters/git/git-address.g.ts";
export type { GitRemote } from "../generated/adapters/git/git-remote.g.ts";
export { GitAddressCodec };
