import {
	ORCHBEE_TERMINAL_FONT_FAMILY,
	ORCHBEE_TERMINAL_TEXT_FONT_FAMILY,
} from '../terminal-presentation';

import type { editor } from './monaco-entry';

/** The fonts Monaco sets an editor's text in on a Mac, before any that stands in for them. */
const MAC_FONTS = ['Menlo', 'Monaco'] as const;

/** What follows the Mac's fonts in Monaco's own list for a Mac. */
const MAC_FALLBACK_FONTS = ["'Courier New'", 'monospace'] as const;

/** The size of the editors' text, in px: the terminal's default. */
const FONT_SIZE = 13;

/**
 * The height of a line of that text, in px, chosen with an editor beside a terminal: a little more
 * open than the terminal's lines, since code is read slower than output and carries marks between
 * its lines, and close enough that the two read as one product.
 */
const LINE_HEIGHT = 19;

/**
 * The product's own text, on every system: the family the terminal sets its text in, with its
 * symbols, at the terminal's default size.
 */
const PRODUCT_TEXT: editor.IEditorOptions = {
	fontFamily: ORCHBEE_TERMINAL_FONT_FAMILY,
	fontSize: FONT_SIZE,
	lineHeight: LINE_HEIGHT,
};

/**
 * The faces of that text as CSS `font` values: the upright one, which holds every weight, and the
 * italic one. The symbols' face loads as a symbol asks for it.
 */
const PRODUCT_FACES: readonly string[] = [
	`${FONT_SIZE}px "${ORCHBEE_TERMINAL_TEXT_FONT_FAMILY}"`,
	`italic ${FONT_SIZE}px "${ORCHBEE_TERMINAL_TEXT_FONT_FAMILY}"`,
];

/**
 * How the page's editors set their text: as the product sets code, in the terminal's family and
 * size on every system, in place of the font Monaco picks for the system it finds the page on. A
 * page that shows a Mac's windows to everyone, as the demo does, has every editor set its text as
 * Monaco does on a Mac, 12 px Menlo on lines one and a half times as tall, in a font that stands
 * in for Menlo where the visitor's system lacks it. It lives apart from Monaco, as the display
 * options do, and an editor takes it as it shows.
 */
class CodeEditorTextStyle {
	#options: editor.IEditorOptions = PRODUCT_TEXT;

	#faces: readonly string[] = PRODUCT_FACES;

	/** What the editors take over Monaco's own text style: the product's, or a Mac's. */
	public readonly getOptions = (): editor.IEditorOptions => this.#options;

	/**
	 * The faces the page serves for that text, as CSS `font` values, which the first editor waits
	 * for; none for a Mac's, whose page loads its own.
	 */
	public readonly getFaces = (): readonly string[] => this.#faces;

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
		this.#faces = [];
	}
}

/** The page's editor text style. */
export const codeEditorTextStyle = new CodeEditorTextStyle();
