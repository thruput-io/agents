import type { Effect } from "effect";
import type { NotValid } from "../../domain/index.ts";
import type { Arguments } from "../common/parsing.ts";
import type { ProbeHandle } from "../common/probe-handle.ts";
import { AckCommand } from "./ack-command.ts";
import { PageCommand } from "./page-command.ts";
import { ReportCommand } from "./report-command.ts";

class ProgressProbeReader {
	private readonly handle: ProbeHandle;

	private constructor(handle: ProbeHandle) {
		this.handle = handle;
		Object.freeze(this);
	}

	static forHandle(handle: ProbeHandle): ProgressProbeReader {
		return new ProgressProbeReader(handle);
	}

	page(args: Arguments): Effect.Effect<PageCommand, NotValid> {
		return PageCommand.from(this.handle, args);
	}

	ack(args: Arguments): Effect.Effect<AckCommand, NotValid> {
		return AckCommand.from(this.handle, args);
	}

	report(args: Arguments): Effect.Effect<ReportCommand, NotValid> {
		return ReportCommand.from(this.handle, args);
	}
}

export { ProgressProbeReader };
