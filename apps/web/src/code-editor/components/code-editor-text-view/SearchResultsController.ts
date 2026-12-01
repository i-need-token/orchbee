import type {
	CodeEditorSearchMatch,
	CodeEditorSearchResults,
	CodeEditorTextPlace,
} from '../../code-editor-search-results';
import type { CodeEditorTextRange } from '../../code-editor-text-handle';
import type { editor } from '../../monaco-entry';
import { markedSearchMatches } from '../../search-match-marks';

/** Whether a line starts what comes after a file's results: the next file's line, as VS Code tells it. */
function startsBlock(line: string): boolean {
	return line !== '' && !line.startsWith(' ');
}

function isBefore(
	one: { readonly column: number; readonly lineNumber: number },
	other: { readonly column: number; readonly lineNumber: number },
): boolean {
	return one.lineNumber === other.lineNumber
		? one.column < other.column
		: one.lineNumber < other.lineNumber;
}

function startOf(range: CodeEditorTextRange): { column: number; lineNumber: number } {
	return { column: range.startColumn, lineNumber: range.startLineNumber };
}

/** A search editor's results in one text editor, whose matches its model has marked. */
export class SearchResultsController implements CodeEditorSearchResults {
	private readonly instance: editor.IStandaloneCodeEditor;

	public constructor(instance: editor.IStandaloneCodeEditor) {
		this.instance = instance;
	}

	public deleteFileResults(): void {
		const model = this.instance.getModel();
		const selections = this.instance.getSelections();
		if (model === null || selections === null) return;
		const lineCount = model.getLineCount();
		const lines = new Set<number>();
		for (const { endLineNumber, startLineNumber } of selections) {
			for (let line = startLineNumber; line <= endLineNumber; line += 1) lines.add(line);
			for (let line = startLineNumber; line >= 1; line -= 1) {
				lines.add(line);
				if (startsBlock(model.getLineContent(line))) break;
			}
			for (let line = startLineNumber + 1; line <= lineCount; line += 1) {
				if (startsBlock(model.getLineContent(line))) break;
				lines.add(line);
			}
		}
		model.pushStackElement();
		model.pushEditOperations(
			selections,
			[...lines].map((line) => ({
				range: {
					endColumn: 1,
					endLineNumber: line + 1,
					startColumn: 1,
					startLineNumber: line,
				},
				text: '',
			})),
			() => null,
		);
		model.pushStackElement();
	}

	public goTo(direction: 'next' | 'previous'): CodeEditorSearchMatch | null {
		const model = this.instance.getModel();
		if (model === null) return null;
		const matches = markedSearchMatches(model);
		const lastLine = model.getLineCount();
		const from =
			this.instance.getSelection()?.getStartPosition() ??
			(direction === 'next'
				? { column: 1, lineNumber: 1 }
				: { column: model.getLineLength(lastLine), lineNumber: lastLine });
		const match =
			direction === 'next'
				? (matches.find((range) => isBefore(from, startOf(range))) ?? matches[0])
				: (matches.filter((range) => isBefore(startOf(range), from)).at(-1) ?? matches.at(-1));
		if (match === undefined) return null;
		this.instance.setSelection(match);
		this.instance.revealLineInCenterIfOutsideViewport(match.startLineNumber);
		this.instance.focus();
		let file = '';
		for (let line = match.startLineNumber; line >= 1; line -= 1) {
			const text = model.getLineContent(line);
			if (!startsBlock(text)) continue;
			file = text.slice(0, -1);
			break;
		}
		return {
			file,
			line: model.getLineContent(match.startLineNumber),
			text: model.getValueInRange(match),
		};
	}

	public line(line: number): string {
		const model = this.instance.getModel();
		return model === null || line < 1 || line > model.getLineCount()
			? ''
			: model.getLineContent(line);
	}

	public onDoubleClick(listener: (place: CodeEditorTextPlace) => boolean): () => void {
		const watch = this.instance.onMouseUp(({ event, target }) => {
			if (event.detail !== 2 || target.position === null) return;
			const { column, lineNumber } = target.position;
			if (listener({ column, line: lineNumber })) this.instance.setPosition(target.position);
		});
		return () => watch.dispose();
	}

	public selectAll(): void {
		const model = this.instance.getModel();
		if (model === null) return;
		const matches = markedSearchMatches(model);
		if (matches.length > 0) {
			this.instance.setSelections(
				matches.map((range) => ({
					positionColumn: range.endColumn,
					positionLineNumber: range.endLineNumber,
					selectionStartColumn: range.startColumn,
					selectionStartLineNumber: range.startLineNumber,
				})),
			);
		}
		this.instance.focus();
	}

	public showStart(): void {
		this.instance.setPosition({ column: 1, lineNumber: 1 });
		this.instance.setScrollPosition({ scrollLeft: 0, scrollTop: 0 });
	}
}
