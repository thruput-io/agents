import { Effect } from "effect";
import { hostError } from "../codecs/adapters/git-address.ts";
import type {
	Host,
	HostError,
	NotReviewable,
	Outcome,
	PackagedChange,
	TargetUrl,
	UnknownFormat,
} from "../domain/index.ts";
import { GitHost } from "./git/git-host.ts";
import { notYetImplementedHost } from "./not-yet-implemented/not-yet-implemented.ts";

const tryHost = (
	host: Host,
	url: TargetUrl,
): Effect.Effect<Host, UnknownFormat> =>
	host.canHandle(url).pipe(Effect.map((): Host => host));

class Hosts implements Host {
	private readonly implementing: readonly [Host, ...Host[]];

	private constructor(implementing: readonly [Host, ...Host[]]) {
		this.implementing = implementing;
		Object.freeze(this);
	}

	static create(): Hosts {
		return new Hosts([GitHost.create(notYetImplementedHost)]);
	}

	static over(implementing: readonly [Host, ...Host[]]): Hosts {
		return new Hosts(implementing);
	}

	canHandle(url: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> {
		return this.findHost(url).pipe(Effect.map((): TargetUrl => url));
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return this.findHost(url).pipe(
			Effect.flatMap((host: Host) => host.getChange(url)),
		);
	}

	postReport(
		url: TargetUrl,
		outcome: Outcome,
	): Effect.Effect<Outcome, HostError> {
		return this.findHost(url).pipe(
			Effect.mapError(hostError),
			Effect.flatMap((host: Host) => host.postReport(url, outcome)),
		);
	}

	private findHost(url: TargetUrl): Effect.Effect<Host, UnknownFormat> {
		const [first, ...rest] = this.implementing;

		return rest.reduce<Effect.Effect<Host, UnknownFormat>>(
			(attempt, next: Host) =>
				attempt.pipe(Effect.catch(() => tryHost(next, url))),
			tryHost(first, url),
		);
	}
}

export { Hosts };
