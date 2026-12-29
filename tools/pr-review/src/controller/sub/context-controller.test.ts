import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { NotValid } from "../../domain/errors.ts";
import { FullContext } from "../../domain/full-context.ts";
import type { ContextReader } from "../../domain/index.ts";
import { Session } from "../../domain/session.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { ContextController } from "./context-controller.ts";

const session = Session.of(
	Effect.runSync(DirectoryPath.from("/work/session-1")),
	TargetUrl.of("https://github.com/org/repo/pull/7"),
);
const sampleContext = FullContext.of({
	files: [{ path: "src/caller.ts", lines: ["run();"] }],
});

it("ContextController freezes itself and forwards session to ContextReader", async () => {
	const received: Session[] = [];
	const store: ContextReader = {
		read: (asked: Session) => {
			received.push(asked);
			return Effect.succeed(sampleContext);
		},
	};
	const ctrl = ContextController.over(store);
	const actual = await Effect.runPromise(ctrl.context(session));

	assert.deepEqual(
		[Object.isFrozen(ctrl), received, actual],
		[true, [session], sampleContext],
	);
});

it("ContextController propagates NotValid failures from ContextReader", async () => {
	const store: ContextReader = {
		read: () => Effect.fail(NotValid),
	};
	const failed = await Effect.runPromise(
		Effect.flip(ContextController.over(store).context(session)),
	);

	assert.equal(failed, NotValid);
});
