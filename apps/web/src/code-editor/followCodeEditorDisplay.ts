import { codeEditorCompactness } from './code-editor-compactness';
import type { CodeEditorDisplay, CodeEditorDisplayOptions } from './code-editor-display';
import { TEXT_EDITOR_PARTS, type CodeEditorParts } from './code-editor-parts';
import { codeEditorTextStyle } from './code-editor-text-style';
import { codeEditorLanguageOptions } from './codeEditorLanguageOptions';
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

/** What the editor shows around its text now: `parts` as compact or not, with its line numbers. */
function shownParts(
	{ compact, shown }: CodeEditorParts,
	sides: readonly editor.ICodeEditor[],
): editor.IDiffEditorOptions {
	if (codeEditorCompactness.isCompact(sides.at(-1)?.getContainerDomNode() ?? null)) return compact;
	const language = sides.at(-1)?.getModel()?.getLanguageId();
	return {
		...(language === undefined
			? null
			: { lineNumbers: codeEditorLanguageOptions(language).lineNumbers }),
		...shown(),
	};
}

/**
 * Makes an editor of a file's text, or the sides of a diff, follow the display options and the page's
 * compactness from now on, with `parts` around its text, set as the page sets its editors' text;
 * `update` gives the editor its options, all of a change at once. As VS Code's Toggle Column Selection Mode does, a change to or from column
 * selection turns what each of `sides` selects into the other kind. Returns what ends it.
 */
export function followCodeEditorDisplay(
	display: CodeEditorDisplay,
	update: (options: editor.IDiffEditorOptions) => void,
	sides: readonly editor.ICodeEditor[],
	parts: CodeEditorParts = TEXT_EDITOR_PARTS,
): () => void {
	let { columnSelection } = display.getOptions();
	const show = (): void => {
		const options = display.getOptions();
		update({
			...codeEditorTextStyle.getOptions(),
			...codeEditorDisplayOptions(options),
			...shownParts(parts, sides),
		});
		if (options.columnSelection === columnSelection) return;
		({ columnSelection } = options);
		for (const side of sides) {
			if (columnSelection) selectColumns(side);
			else selectText(side);
		}
	};
	show();
	const stopDisplay = display.subscribe(show);
	const stopCompactness = codeEditorCompactness.subscribe(show);
	return () => {
		stopDisplay();
		stopCompactness();
	};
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
