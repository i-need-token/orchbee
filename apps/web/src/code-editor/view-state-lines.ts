import type { editor } from './monaco-entry';

/** The text an editor shows, as its lines place it. */
type EditorLines = Pick<editor.ITextModel, 'getLineCount' | 'getLineLength' | 'validatePosition'>;

/**
 * The line at the top of an editor left in `state`, from 0, with the part of its text scrolled past,
 * as VS Code's Markdown preview reads where an editor's visible text starts.
 */
export function topLineOfViewState(
	{ viewState }: editor.ICodeEditorViewState,
	lines: EditorLines,
): number {
	const { column, lineNumber } = lines.validatePosition(viewState.firstPosition);
	// A line scrolled partly out of sight is not the first visible one.
	if (viewState.firstPositionDeltaTop < 0) return Math.min(lineNumber, lines.getLineCount() - 1);
	return lineNumber - 1 + (column - 1) / (lines.getLineLength(lineNumber) + 2);
}

/**
 * The state of an editor whose view starts at `line`, from 0 with the part of its text to scroll
 * past, as VS Code's Markdown preview scrolls an editor; what else `state` keeps stays as it is.
 */
export function viewStateAtLine(
	state: editor.ICodeEditorViewState | undefined,
	line: number,
	lines: EditorLines,
): editor.ICodeEditorViewState {
	const index = Math.min(Math.max(0, Math.floor(line)), lines.getLineCount() - 1);
	const lineNumber = index + 1;
	const part = Math.min(Math.max(0, line - index), 1);
	const column = Math.floor(part * lines.getLineLength(lineNumber)) + 1;
	return {
		contributionsState: state?.contributionsState ?? {},
		cursorState: state?.cursorState ?? [],
		viewState: {
			firstPosition: { column, lineNumber },
			firstPositionDeltaTop: 0,
			scrollLeft: state?.viewState.scrollLeft ?? 0,
		},
	};
}
