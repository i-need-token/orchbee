import type { editor } from './monaco-entry';

/**
 * Has Monaco measure its fonts again whenever the page has finished fetching faces. Monaco measures
 * a font once and keeps its widths, so a face that arrives after an editor showed, later than the
 * first editor waited for it or as text first asks for it, would leave the caret and every selection
 * beside the text.
 */
export function followCodeEditorFonts(
	fonts: FontFaceSet,
	monaco: { readonly editor: Pick<typeof editor, 'remeasureFonts'> },
): void {
	fonts.addEventListener('loadingdone', () => {
		monaco.editor.remeasureFonts();
	});
}
