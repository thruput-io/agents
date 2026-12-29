import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Session } from "./session.ts";
import { TargetUrl } from "./target-url.ts";
import { WritableWorkspaceDirectory } from "./writable-workspace-directory.ts";

it("WritableWorkspaceDirectory creates a Session encoding TargetUrl and Session.from decodes it", () => {
	const dir = mkdtempSync(join(tmpdir(), "session-domain-"));
	const workspace = Effect.runSync(WritableWorkspaceDirectory.from(dir));
	const url = TargetUrl.of("https://github.com/org/repo/pull/65");
	const session = workspace.sessionDir(url);
	const raw = session.directory().format((p) => p);
	const restored = Effect.runSync(Session.from(raw));
	assert.deepEqual(
		[
			workspace.directory().format((p) => p),
			restored.targetUrl().address(),
			restored.directory().format((p) => p),
		],
		[dir, url.address(), raw],
	);
});

it("WritableWorkspaceDirectory rejects missing directories and Session.from rejects unencoded paths", () => {
	const missing = Effect.runSync(
		Effect.flip(WritableWorkspaceDirectory.from("/nonexistent/workdir/path")),
	);
	const badSession = Effect.runSync(
		Effect.flip(Session.from("/work/plain-session")),
	);
	assert.deepEqual(
		[
			missing.match({ workdirFailed: () => "workdirFailed" }),
			badSession.match({ notValid: () => "notValid" }),
		],
		["workdirFailed", "notValid"],
	);
});
