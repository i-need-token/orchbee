import type { editor } from './monaco-entry';

/** How Monaco sizes an editor's text on a Mac: 12 px text on lines one and a half times as tall. */
const MAC_TEXT_SIZE = { fontSize: 12, lineHeight: 18 } satisfies editor.IEditorOptions;

/**
 * How large the page's editors set their text. Monaco sizes it for the system it finds the page on,
 * 12 px text on 18 px lines on a Mac and 14 px on 19 px elsewhere, unless the page shows a Mac's
 * windows to everyone, as the demo does, and has every editor size its text as a Mac's. The font
 * stays the one Monaco chooses for the system. It lives apart from Monaco, as the display options
 * do, and an editor takes it as it shows.
 */
class CodeEditorTextSize {
	#options: editor.IEditorOptions = {};

	/** What the editors take over Monaco's own sizes: nothing, or a Mac's. */
	public readonly getOptions = (): editor.IEditorOptions => this.#options;

	/** Has every editor that shows from now on size its text as Monaco does on a Mac. */
	public setMac(): void {
		this.#options = MAC_TEXT_SIZE;
	}
}

/** The page's editor text size. */
export const codeEditorTextSize = new CodeEditorTextSize();
