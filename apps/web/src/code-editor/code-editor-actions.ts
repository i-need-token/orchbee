/**
 * The Actions over every editor of the page, which the Workbench registers once, and Toggle Word
 * Wrap, which the overlay's text tab registers over its own.
 */
export const CODE_EDITOR_ACTION_IDS = {
	fontZoomIn: 'code-editor.font-zoom-in',
	fontZoomOut: 'code-editor.font-zoom-out',
	fontZoomReset: 'code-editor.font-zoom-reset',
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
} as const;

/**
 * The Action that runs Monaco's command `monacoId`, which is VS Code's command of that identity, in
 * the editor that registers it: the one with the keys, or the one that had them last.
 */
export function codeEditorCommandActionId(monacoId: string): string {
	return `code-editor.command.${monacoId}`;
}
