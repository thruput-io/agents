import { Effect } from "effect";
import { NoPage, type NotValid, UnknownFormat } from "../../domain/errors.ts";
import type {
	Host,
	NotReviewable,
	PackagedChange,
	PageStanding,
	Pages,
	TargetUrl,
	Verdict,
} from "../../domain/index.ts";
import type { Surface } from "../../domain/surface.ts";

const hostPosting = (postReport: Host["postReport"]): Host => ({
	canHandle: (): Effect.Effect<TargetUrl, UnknownFormat> =>
		Effect.fail(UnknownFormat),
	getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.fail(UnknownFormat),
	postReport,
});

const recordingHost = (posted: (readonly Verdict[])[]): Host =>
	hostPosting((_url: TargetUrl, verdicts: readonly Verdict[]) =>
		Effect.sync((): readonly Verdict[] => {
			posted.push(verdicts);
			return verdicts;
		}),
	);

const pagesAllowing =
	(
		onSurface: (verdict: Verdict) => Effect.Effect<Verdict, NotValid> = (
			verdict: Verdict,
		): Effect.Effect<Verdict, NotValid> => Effect.succeed(verdict),
	): (() => Pages) =>
	(): Pages => ({
		total: (): Effect.Effect<readonly [], NoPage> => Effect.fail(NoPage),
		at: (): Effect.Effect<Surface, NoPage> => Effect.fail(NoPage),
		viewAt: (): Effect.Effect<PageStanding, NoPage> => Effect.fail(NoPage),
		onSurface,
	});

export { hostPosting, pagesAllowing, recordingHost };
