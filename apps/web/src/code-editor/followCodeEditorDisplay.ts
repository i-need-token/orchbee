import type { CodeEditorDisplay, CodeEditorDisplayOptions } from './code-editor-display';
import type { editor } from './monaco-entry';

/** The display options as Monaco takes them. */
function codeEditorDisplayOptions({
	columnSelection,
	minimap,
	multiCursorModifier,
	renderControlCharacters,
	renderWhitespace,
	stickyScroll,
}: CodeEditorDisplayOptions): editor.IEditorOptions {
	return {
		columnSelection,
		minimap: { enabled: minimap },
		multiCursorModifier,
		renderControlCharacters,
		renderWhitespace,
		stickyScroll: { enabled: stickyScroll },
	};
}

/**
 * Makes an editor of a file's text, or the sides of a diff, follow the display options from now on;
 * `update` gives the editor its options. As VS Code's Toggle Column Selection Mode does, a change to
 * or from column selection turns what each of `sides` selects into the other kind. Returns what ends
 * it.
 */
export function followCodeEditorDisplay(
	display: CodeEditorDisplay,
	update: (options: editor.IEditorOptions) => void,
	sides: readonly editor.ICodeEditor[],
): () => void {
	let { columnSelection } = display.getOptions();
	const show = (): void => {
		const options = display.getOptions();
		update(codeEditorDisplayOptions(options));
		if (options.columnSelection === columnSelection) return;
		({ columnSelection } = options);
		for (const side of sides) {
			if (columnSelection) selectColumns(side);
			else selectText(side);
		}
	};
	show();
	return display.subscribe(show);
}

/** Selects the columns between the ends of the primary selection. */
function selectColumns(side: editor.ICodeEditor): void {
	const selection = side.getSelection();
	if (selection === null) return;
	const start = {
		column: selection.selectionStartColumn,
		lineNumber: selection.selectionStartLineNumber,
	};
	const position = { column: selection.positionColumn, lineNumber: selection.positionLineNumber };
	// Monaco answers a place in the view that is not `position`'s with the one that is.
	side.trigger('orchbee', '_moveTo', { position: start, viewPosition: start });
	side.trigger('orchbee', 'columnSelect', {
		doColumnSelect: true,
		mouseColumn: side.getVisibleColumnFromPosition(position),
		position,
		viewPosition: position,
	});
}

/** Selects the text from where the selected columns start to where they end. */
function selectText(side: editor.ICodeEditor): void {
	const selections = side.getSelections();
	const first = selections?.[0];
	const last = selections?.at(-1);
	if (first === undefined || last === undefined) return;
	side.setSelection({
		positionColumn: last.positionColumn,
		positionLineNumber: last.positionLineNumber,
		selectionStartColumn: first.selectionStartColumn,
		selectionStartLineNumber: first.selectionStartLineNumber,
	});
}
