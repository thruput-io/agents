import type { TaskOptions } from "simple-git";
import { z } from "zod";
import { TargetUrl } from "../domain/target-url.ts";
import { TargetAddress } from "../generated/domain/target-address.g.ts";
import { instanceOf, TargetUrlCodec } from "./domain-codecs.ts";

const GitAddress = z.object({
	remote: TargetAddress,
	base: TargetAddress,
	head: TargetAddress,
});

type GitAddress = z.output<typeof GitAddress>;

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

const listRemoteArgsOf = ({ remote, base, head }: GitAddress): TaskOptions => [
	remote,
	base,
	head,
];

const cloneOptionsOf = ({ head }: GitAddress): TaskOptions => [
	"--branch",
	head,
];

const diffArgsOf = ({ base, head }: GitAddress): TaskOptions => [
	`origin/${base}...origin/${head}`,
];

export type { GitAddress };
export { cloneOptionsOf, diffArgsOf, GitAddressCodec, listRemoteArgsOf };
