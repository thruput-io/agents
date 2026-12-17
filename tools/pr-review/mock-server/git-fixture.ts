import { execFileSync } from "node:child_process";
import { strToU8, zipSync } from "fflate";

const RADIX = 10;

interface FixtureMetadata {
	readonly baseSha: string;
	readonly headSha: string;
	readonly changedFiles: number;
	readonly additions: number;
	readonly deletions: number;
	readonly commits: number;
	readonly title: string;
}

const gitIn = (repoDir: string, args: readonly string[]): string =>
	execFileSync("git", ["--git-dir", repoDir, ...args], {
		encoding: "utf8",
	}).trim();

const prefixedPath = (prefix: string, file: string): string => {
	if (prefix.length > 0) {
		return `${prefix}/${file}`;
	}
	return file;
};

const zipTreeFromGit = (
	repoDir: string,
	sha: string,
	prefix: string,
): Uint8Array => {
	const files = gitIn(repoDir, ["ls-tree", "-r", "--name-only", sha])
		.split("\n")
		.filter((line) => line.length > 0);
	const entries = files.map((file): readonly [string, Uint8Array] => [
		prefixedPath(prefix, file),
		strToU8(gitIn(repoDir, ["show", `${sha}:${file}`])),
	]);
	return zipSync(Object.fromEntries(entries));
};

const parseNumstat = (row: string, index: number): number => {
	const raw = row.split("\t")[index];
	if (raw === undefined) {
		return 0;
	}
	return Number.parseInt(raw, RADIX);
};

const fixtureMetadata = (repoDir: string): FixtureMetadata => {
	const range = "refs/heads/main..refs/heads/first-review";
	const rows = gitIn(repoDir, ["diff", "--numstat", range])
		.split("\n")
		.filter((line) => line.length > 0);
	return {
		baseSha: gitIn(repoDir, ["rev-parse", "refs/heads/main"]),
		headSha: gitIn(repoDir, ["rev-parse", "refs/heads/first-review"]),
		changedFiles: rows.length,
		additions: rows.reduce((sum, row) => sum + parseNumstat(row, 0), 0),
		deletions: rows.reduce((sum, row) => sum + parseNumstat(row, 1), 0),
		commits: Number.parseInt(
			gitIn(repoDir, ["rev-list", "--count", range]),
			RADIX,
		),
		title: gitIn(repoDir, [
			"log",
			"-1",
			"--format=%s",
			"refs/heads/first-review",
		]),
	};
};

export { fixtureMetadata, zipTreeFromGit };
