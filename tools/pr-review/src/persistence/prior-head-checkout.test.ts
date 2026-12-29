import assert from "node:assert/strict";
import fs from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { zipSync } from "fflate";
import git from "isomorphic-git";
import { Archive } from "../domain/archive.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { PriorReview } from "../domain/prior-review.ts";
import { ReviewThreads } from "../domain/review-threads.ts";
import { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { surfaceStore } from "./surface-store.ts";

const zipText = (files: Readonly<Record<string, string>>): Archive =>
	Archive.of(
		zipSync(
			Object.fromEntries(
				Object.entries(files).map(([name, body]) => [
					name,
					new TextEncoder().encode(body),
				]),
			),
		),
	);

it("commits refs/heads/prior-head and prunes files removed between prior-head and head", async () => {
	const raw = await mkdtemp(join(tmpdir(), "prior-head-"));
	const session = Session.of(
		Effect.runSync(DirectoryPath.from(raw)),
		TargetUrl.of("https://github.com/o/r/pull/5"),
	);
	const base = zipText({ "src/keep.ts": "export const k = 1;\n" });
	const prior = zipText({
		"src/keep.ts": "export const k = 2;\n",
		"src/temp-in-prior.ts": "export const t = 1;\n",
	});
	const head = zipText({ "src/keep.ts": "export const k = 3;\n" });
	const change = PackagedChange.of(session.targetUrl(), base, head).withPrior(
		PriorReview.of(prior, ReviewThreads.empty()),
	);
	await Effect.runPromise(surfaceStore.write(session, change));
	const repoDir = join(raw, "repo");
	const branches = await git.listBranches({ fs, dir: repoDir });

	assert.deepEqual(
		[branches.sort(), fs.existsSync(join(repoDir, "src/temp-in-prior.ts"))],
		[["base", "head", "prior-head"], false],
	);
});
