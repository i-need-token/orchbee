import type { editor } from '../../monaco-entry';

/** Follows its line through edits, and shows nothing. */
const MARK: editor.IModelDecorationOptions = {};

/**
 * The lines a text's conflicts start on, each followed through edits by a mark that names its
 * conflict. A conflict read again where its mark has moved keeps that mark, and no other ever takes
 * it: Monaco goes on showing the lenses of a list it replaced until it has resolved the next one's.
 */
export class MergeConflictStarts {
	private marks: readonly string[] = [];
	private model: editor.ITextModel | null = null;

	public dispose(): void {
		this.follow(null, []);
	}

	/** Follows the conflicts that start on these lines of `model`, and no others. */
	public follow(model: editor.ITextModel | null, lines: readonly number[]): void {
		const starts = new Set(lines);
		const kept = new Map<number, string>();
		const ended: string[] = [];
		for (const mark of this.marks) {
			const line = model === this.model ? this.line(mark) : null;
			if (line !== null && starts.has(line) && !kept.has(line)) kept.set(line, mark);
			else ended.push(mark);
		}
		if (this.model?.isDisposed() === false) this.model.deltaDecorations(ended, []);
		this.model = model;
		this.marks = lines.flatMap((line) => {
			const range = { endColumn: 1, endLineNumber: line, startColumn: 1, startLineNumber: line };
			return kept.get(line) ?? model?.deltaDecorations([], [{ options: MARK, range }]) ?? [];
		});
	}

	/** The line the conflict of `mark` starts on now, or null once it is gone. */
	public line(mark: string): number | null {
		return this.model?.getDecorationRange(mark)?.startLineNumber ?? null;
	}

	/** The mark of each conflict, in the order of the lines. */
	public list(): readonly string[] {
		return this.marks;
	}
}
