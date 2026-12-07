import type { editor } from './monaco-entry';

/** The fonts Monaco sets an editor's text in on a Mac, before any that stands in for them. */
const MAC_FONTS = ['Menlo', 'Monaco'] as const;

/** What follows the Mac's fonts in Monaco's own list for a Mac. */
const MAC_FALLBACK_FONTS = ["'Courier New'", 'monospace'] as const;

/**
 * How the page's editors set their text. Monaco sets it for the system it finds the page on: on a
 * Mac, 12 px Menlo on lines one and a half times as tall, and elsewhere another system's font at
 * 14 px on 19 px lines. A page that shows a Mac's windows to everyone, as the demo does, has every
 * editor set its text as a Mac's, in a font that stands in for Menlo where the visitor's system
 * lacks it. It lives apart from Monaco, as the display options do, and an editor takes it as it
 * shows.
 */
class CodeEditorTextStyle {
	#options: editor.IEditorOptions = {};

	/** What the editors take over Monaco's own text style: nothing, or a Mac's. */
	public readonly getOptions = (): editor.IEditorOptions => this.#options;

	/**
	 * Has every editor that shows from now on set its text as Monaco does on a Mac, in `lookalike`
	 * where the system has neither of a Mac's fonts.
	 */
	public setMac(lookalike: string): void {
		this.#options = {
			fontFamily: [...MAC_FONTS, `'${lookalike}'`, ...MAC_FALLBACK_FONTS].join(', '),
			fontSize: 12,
			lineHeight: 18,
		};
	}
}

/** The page's editor text style. */
export const codeEditorTextStyle = new CodeEditorTextStyle();
