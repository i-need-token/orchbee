import type { CodeEditorGoToLine, CodeEditorGoToLineTarget } from './code-editor-text-handle';
import type { editor } from './monaco-entry';
import { columnFromVisibleColumn, visibleColumn } from './text-editor-columns';

/** A place in a model, as Monaco names one. */
interface ModelPosition {
	readonly column: number;
	readonly lineNumber: number;
}

/** A range in a model, as Monaco names one. */
interface ModelRange {
	readonly endColumn: number;
	readonly endLineNumber: number;
	readonly startColumn: number;
	readonly startLineNumber: number;
}

/** What a value names, and where in the model the cursor would go for it. */
interface GoToLineReading {
	readonly position: ModelPosition | null;
	readonly target: CodeEditorGoToLineTarget;
}

/** The overview ruler color VS Code's Go to Line marks the line with. */
const RANGE_HIGHLIGHT_RULER = { id: 'editorOverviewRuler.rangeHighlightForeground' };

/**
 * Go to Line on the model `instance` shows now, or null while it shows none, as VS Code's quick
 * access runs it: each value previews its place with the line highlighted, and cancelling restores
 * the view as it was, or as the last cursor move left it.
 */
export function startGoToLine(
	instance: editor.IStandaloneCodeEditor,
	monaco: Pick<typeof editor, 'OverviewRulerLane'>,
): CodeEditorGoToLine | null {
	const model = instance.getModel();
	if (model === null) return null;
	let viewState = instance.saveViewState();
	const cursorMoves = instance.onDidChangeCursorPosition(() => {
		viewState = instance.saveViewState();
	});
	const highlight = instance.createDecorationsCollection();
	let running = true;
	const showing = (): boolean => running && instance.getModel() === model;
	const end = (): void => {
		running = false;
		cursorMoves.dispose();
		highlight.clear();
	};
	const restore = (): void => {
		if (showing() && viewState !== null) instance.restoreViewState(viewState);
		end();
	};
	const placeOf = (value: string): ModelPosition | null =>
		showing() ? readGoToLine(model, value).position : null;
	return {
		accept: (value) => {
			const position = placeOf(value);
			if (position === null) {
				restore();
				return;
			}
			end();
			const range = rangeAt(position);
			instance.setSelection(range, 'code.jump');
			instance.revealRangeInCenter(range);
			instance.focus();
		},
		cancel: restore,
		describe: (value) =>
			model.isDisposed() ? { kind: 'line-prompt', lines: 1 } : readGoToLine(model, value).target,
		preview: (value) => {
			const position = placeOf(value);
			if (position === null) {
				highlight.clear();
				return;
			}
			const range = rangeAt(position);
			instance.revealRangeInCenter(range);
			highlight.set([
				{ options: { className: 'rangeHighlight', isWholeLine: true }, range },
				{
					options: {
						overviewRuler: {
							color: RANGE_HIGHLIGHT_RULER,
							position: monaco.OverviewRulerLane.Full,
						},
					},
					range,
				},
			]);
		},
	};
}

/** The empty range at a place, which VS Code's Go to Line selects. */
function rangeAt({ column, lineNumber }: ModelPosition): ModelRange {
	return {
		endColumn: column,
		endLineNumber: lineNumber,
		startColumn: column,
		startLineNumber: lineNumber,
	};
}

function clamp(value: number, last: number): number {
	return Math.min(Math.max(1, value), last);
}

/** VS Code's `parsePosition` for Go to Line, without its prefix and with character positions from 1. */
function readGoToLine(model: editor.ITextModel, raw: string): GoToLineReading {
	const value = raw.trim();
	const { tabSize } = model.getOptions();
	if (value.startsWith(':')) {
		const characters = model.getValueLength();
		let offset = Number.parseInt(value.slice(1), 10);
		if (Number.isNaN(offset))
			return { position: null, target: { characters, kind: 'offset-prompt' } };
		const reverse = offset < 0;
		// Positions count from 1, and the model's from 0.
		offset -= Math.sign(offset);
		if (reverse) offset += characters;
		const position = model.getPositionAt(offset);
		const column =
			visibleColumn(model.getLineContent(position.lineNumber), position.column, tabSize) + 1;
		return { position, target: { column, kind: 'position', line: position.lineNumber } };
	}
	const parts = value.split(/[,:#]/u);
	const lines = model.getLineCount();
	const typedLine = Number.parseInt(parts[0]?.trim() ?? '', 10);
	if (Number.isNaN(typedLine)) return { position: null, target: { kind: 'line-prompt', lines } };
	const line = clamp(typedLine >= 0 ? typedLine : lines + 1 + typedLine, lines);
	const start = { column: 1, lineNumber: line };
	if (parts.length < 2) return { position: start, target: { kind: 'line', line } };
	const content = model.getLineContent(line);
	const columns = visibleColumn(content, model.getLineMaxColumn(line), tabSize) + 1;
	const typedColumn = Number.parseInt(parts[1]?.trim() ?? '', 10);
	if (Number.isNaN(typedColumn)) {
		return { position: start, target: { columns, kind: 'column-prompt', line } };
	}
	const column = clamp(typedColumn >= 0 ? typedColumn : columns + typedColumn, columns);
	return {
		position: { column: columnFromVisibleColumn(content, column - 1, tabSize), lineNumber: line },
		target: { column, kind: 'position', line },
	};
}
