/**
 * Kitty's Unicode placeholder. A cell that begins with it stands for a piece of an image, which the
 * Host projects as a placement of its own; the character is an address, not text to show.
 */
const PLACEHOLDER = '\u{10EEEE}';

/** Each placeholder in a longer text, with the marks that say which piece of the image it is. */
const PLACEHOLDER_CELLS = /\u{10EEEE}\p{M}*/gu;

/** The text a cell shows and a screen reader hears: none for a piece of an image. */
export function shownCellText(text: string): string {
	return text.startsWith(PLACEHOLDER) ? '' : text;
}

/** The text of several cells as they show it, with a space for each piece of an image. */
export function shownText(text: string): string {
	return text.replaceAll(PLACEHOLDER_CELLS, ' ');
}
