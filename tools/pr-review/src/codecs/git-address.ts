import type { TaskOptions } from "simple-git";
import { z } from "zod";
import { TargetUrl } from "../domain/target-url.ts";
import { TargetAddress } from "../generated/domain/target-address.g.ts";
import { encodeTargetUrl, instanceOf } from "./domain-codecs.ts";

const GitAddress = z.object({
	remote: TargetAddress,
	base: TargetAddress,
	head: TargetAddress,
});

type GitAddress = z.output<typeof GitAddress>;

const RANGE = /^(?<remote>.+)@(?<base>[^.]+(?:\.[^.]+)*)\.\.(?<head>[^.].*)$/u;

const EncodeGitAddress = instanceOf(TargetUrl)
	.transform((url: TargetUrl, ctx: z.RefinementCtx): GitAddress => {
		const groups = RANGE.exec(encodeTargetUrl(url))?.groups;

		if (groups === undefined) {
			ctx.issues.push({
				code: "custom",
				input: url,
				message: "Invalid git address",
			});
			return z.NEVER;
		}

		const { remote, base, head } = groups;

		if (remote === undefined || base === undefined || head === undefined) {
			ctx.issues.push({
				code: "custom",
				input: url,
				message: "Invalid git address",
			});
			return z.NEVER;
		}

		return { remote, base, head };
	})
	.pipe(GitAddress);

const encodeGitAddress = (url: TargetUrl): GitAddress =>
	EncodeGitAddress.decode(url);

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
export { cloneOptionsOf, diffArgsOf, encodeGitAddress, listRemoteArgsOf };
