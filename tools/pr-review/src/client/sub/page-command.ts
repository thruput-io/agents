import { Effect } from "effect";
import { decode as decodePage } from "../../codecs/sub/page-request.ts";
import type {
	Forward,
	NoPage,
	NotValid,
	PageStanding,
} from "../../domain/index.ts";
import { PageBody } from "../../generated/client/review-tool-probe.g.ts";
import { type Arguments, namedRequest } from "../common/parsing.ts";
import type { ProbeHandle } from "../common/probe-handle.ts";
import { type PageSink, ProbeSession } from "./probe-session.ts";

class PageCommand {
	private readonly target: ProbeSession;
	private readonly steps: readonly Forward[];

	private constructor(target: ProbeSession, steps: readonly Forward[]) {
		this.target = target;
		this.steps = Object.freeze([...steps]);
		Object.freeze(this);
	}

	static from(
		handle: ProbeHandle,
		args: Arguments,
	): Effect.Effect<PageCommand, NotValid> {
		return namedRequest(PageBody, decodePage, [handle.toArg(), ...args]).pipe(
			Effect.map((decoded) => {
				const [pair, steps] = decoded;
				const [probe, session] = pair;
				return new PageCommand(ProbeSession.of(probe, session), steps);
			}),
		);
	}

	pageOn(sink: PageSink): Effect.Effect<PageStanding, NotValid | NoPage> {
		return this.target.pageWith(
			this.steps.reduce((acc, forward) => acc.step(forward), sink),
		);
	}
}

export { PageCommand };
