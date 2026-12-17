/**
 * The Actions over every editor of the page, which the Workbench registers once, and Find, Format
 * Document, Redo, Replace, Toggle Word Wrap and Undo, which the overlay's active tab registers over
 * its own.
 */
export const CODE_EDITOR_ACTION_IDS = {
	find: 'code-editor.find',
	fontZoomIn: 'code-editor.font-zoom-in',
	fontZoomOut: 'code-editor.font-zoom-out',
	fontZoomReset: 'code-editor.font-zoom-reset',
	formatDocument: 'code-editor.format-document',
	redo: 'code-editor.redo',
	replace: 'code-editor.replace',
	setRenderWhitespaceAll: 'code-editor.render-whitespace.set-all',
	setRenderWhitespaceBoundary: 'code-editor.render-whitespace.set-boundary',
	setRenderWhitespaceNone: 'code-editor.render-whitespace.set-none',
	setRenderWhitespaceSelection: 'code-editor.render-whitespace.set-selection',
	setRenderWhitespaceTrailing: 'code-editor.render-whitespace.set-trailing',
	toggleColumnSelection: 'code-editor.column-selection.toggle',
	toggleControlCharacters: 'code-editor.control-characters.toggle',
	toggleMinimap: 'code-editor.minimap.toggle',
	toggleMultiCursorModifier: 'code-editor.multi-cursor-modifier.toggle',
	toggleRenderWhitespace: 'code-editor.render-whitespace.toggle',
	toggleStickyScroll: 'code-editor.sticky-scroll.toggle',
	toggleWordWrap: 'code-editor.word-wrap.toggle',
	undo: 'code-editor.undo',
} as const;

/**
 * The Action that runs Monaco's command `monacoId`, which is VS Code's command of that identity, in
 * the editor that registers it: the one with the keys, or the one that had them last.
 */
export function codeEditorCommandActionId(monacoId: string): string {
	return `code-editor.command.${monacoId}`;
}
