import { type Change, diffLines } from "diff";
import checkout from "../../schemas/checkout.json" with { type: "json" };
import {
	type FileAnchor,
	lineAnchorLineMin as minLine,
	SurfaceFile,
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
