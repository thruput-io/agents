import { type Change, diffLines } from "diff";
import checkout from "../../schemas/checkout.json" with { type: "json" };
import type { ReviewThreads } from "../domain/review-threads.ts";
import {
	type FileAnchor,
	type LedgerAnchorOutput,
	lineAnchorLineMin as minLine,
	SurfaceFile,
	type SurfaceFragment,
	type SurfaceLine,
} from "../generated/domain/domain.g.ts";

const LINE_CONTENT = /[^\r\n]+|(?<=^|\n)(?=\r?\n)/gu;

type Files = readonly SurfaceFile[];
type SpanList = readonly DiffSpan[];
type Assembler = FileSurfaceAssembler;

interface BufferedChanges {
	readonly added: readonly Change[];
	readonly context: readonly Change[];
}

interface DiffSpan {
	readonly appendTo: (acc: Assembler) => Assembler;
}

interface DiffSpanCatalog {
	readonly fromChange: (change: Change) => DiffSpan;
	readonly between: (base: Response, head: Response) => Promise<SpanList>;
}

const EMPTY_BUFFER: BufferedChanges = Object.freeze({ added: [], context: [] });

class FileSurfaceAssembler {
	private readonly draft: SurfaceFile;
	private readonly ready: Files;
	private readonly buf: BufferedChanges;
	private constructor(draft: SurfaceFile, ready: Files, buf: BufferedChanges) {
		this.draft = draft;
		this.ready = ready;
		this.buf = buf;
		Object.freeze(this);
	}
	static assemble(location: FileAnchor, spans: SpanList): Files {
		const draft: SurfaceFile = { path: location.file, fragments: [] };
		const seed = new FileSurfaceAssembler(draft, [], EMPTY_BUFFER);
		return spans
			.reduce((acc, span) => span.appendTo(acc), seed)
			.flushAdded()
			.flushContext()
			.ready.map((file) => SurfaceFile.decode(file));
	}
	static narrow(
		location: FileAnchor,
		baseFiles: Files,
		priorAndThreads: {
			readonly priorFiles: Files;
			readonly threads: ReviewThreads;
		},
	): Files {
		const anchors: LedgerAnchorOutput[] = [];
		const target = {
			acceptActiveAnchor: (anchor: LedgerAnchorOutput): void => {
				if (anchor.file === location.file) {
					anchors.push(anchor);
				}
			},
		};
		priorAndThreads.threads.deliverActiveAnchorsTo(target);
		if (anchors.some((a) => a.line === undefined)) {
			return baseFiles;
		}
		const priorLines = priorAndThreads.priorFiles
			.flatMap((file) => file.fragments)
			.flatMap(surfaceLinesOf);
		const spans = baseFiles
			.flatMap((file) => file.fragments)
			.flatMap((frag) => narrowFragment(frag, priorLines, anchors));
		return FileSurfaceAssembler.assemble(location, spans);
	}
	private flushContext(): Assembler {
		if (this.buf.context.length === 0) {
			return this;
		}
		const { fragments, path } = this.draft;
		const lines = this.buf.context.flatMap((item) =>
			Array.from(item.value.matchAll(LINE_CONTENT), (hit) => hit[0]),
		);
		const { value } = SurfaceFile.shape.fragments.element.options[1].shape.kind;
		const frag = { kind: value, lines };
		const draft: SurfaceFile = { path, fragments: [...fragments, frag] };
		const ready = this.ready.map(() => draft);
		return new FileSurfaceAssembler(draft, ready, EMPTY_BUFFER);
	}
	private flushAdded(): Assembler {
		if (this.buf.added.length === 0) {
			return this;
		}
		const { fragments, path } = this.draft;
		const start = fragments.reduce((sum, el) => sum + el.lines.length, minLine);
		const { shape } = SurfaceFile.shape.fragments.element.options[0];
		const raw = this.buf.added.flatMap((item) =>
			Array.from(item.value.matchAll(LINE_CONTENT), (hit) => hit[0]),
		);
		const lines = raw.map((text, idx) => ({
			idToReportViolationOn: path + checkout.lineSeparator + (start + idx),
			text,
		}));
		const nextFrag = { kind: shape.kind.value, side: shape.side.value, lines };
		const draft: SurfaceFile = { path, fragments: [...fragments, nextFrag] };
		return new FileSurfaceAssembler(draft, [draft], EMPTY_BUFFER);
	}
	appendAdded(change: Change): Assembler {
		const base = this.flushContext();
		const buf = { added: [...base.buf.added, change], context: [] };
		return new FileSurfaceAssembler(base.draft, base.ready, buf);
	}
	appendContext(change: Change): Assembler {
		const base = this.flushAdded();
		const buf = { added: [], context: [...base.buf.context, change] };
		return new FileSurfaceAssembler(base.draft, base.ready, buf);
	}
}

const surfaceLinesOf = (frag: SurfaceFragment): readonly SurfaceLine[] => {
	const { value } = SurfaceFile.shape.fragments.element.options[0].shape.kind;
	if (frag.kind === value) {
		return frag.lines;
	}
	return [];
};

const narrowFragment = (
	frag: SurfaceFragment,
	priorLines: readonly SurfaceLine[],
	anchors: readonly LedgerAnchorOutput[],
): SpanList => {
	const { value } = SurfaceFile.shape.fragments.element.options[0].shape.kind;
	if (frag.kind !== value) {
		return frag.lines.map((line) =>
			DiffSpan.fromChange({
				value: line + checkout.newline,
				count: minLine,
				added: false,
				removed: false,
			}),
		);
	}
	const anchorIds = anchors.flatMap((a): readonly FileAnchor[] => {
		if (a.line === undefined) {
			return [];
		}
		return [{ file: a.file + checkout.lineSeparator + a.line }];
	});
	const retained = frag.lines.some((sl) =>
		anchorIds.some((id) => id.file === sl.idToReportViolationOn),
	);
	return frag.lines.map((sl) =>
		DiffSpan.fromChange({
			value: sl.text + checkout.newline,
			count: minLine,
			added:
				retained ||
				priorLines.some(
					(pl) => pl.idToReportViolationOn === sl.idToReportViolationOn,
				),
			removed: false,
		}),
	);
};

const removedSpan: DiffSpan = Object.freeze({
	appendTo: (acc: Assembler): Assembler => acc,
});

const DiffSpan: DiffSpanCatalog = Object.freeze({
	fromChange(change: Change): DiffSpan {
		if (change.removed) {
			return removedSpan;
		}
		if (change.added) {
			return Object.freeze({
				appendTo: (acc: Assembler): Assembler => acc.appendAdded(change),
			});
		}
		return Object.freeze({
			appendTo: (acc: Assembler): Assembler => acc.appendContext(change),
		});
	},
	async between(base: Response, head: Response): Promise<SpanList> {
		const [baseText, headText] = await Promise.all([base.text(), head.text()]);
		return diffLines(baseText, headText).map(DiffSpan.fromChange);
	},
});

export { DiffSpan, FileSurfaceAssembler, LINE_CONTENT };
