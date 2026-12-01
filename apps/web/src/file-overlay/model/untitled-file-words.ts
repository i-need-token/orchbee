/** How much of the first line VS Code looks at. */
export const UNTITLED_FILE_LINE_LENGTH = 400;
/** The longest name VS Code takes from it. */
const NAME_LENGTH = 40;
/** The character that turns what follows it right to left, which VS Code drops from the name. */
const RIGHT_TO_LEFT_OVERRIDE = /‮/gu;
/** A character of a word, as VS Code's words are separated by default. */
const WORD_CHARACTER = /[^\s`~!@#$%^&*()\-=+[{\]}\\|;:'",.<>/?]/u;

/**
 * What VS Code names a new file by: the words its first line starts with, with single spaces between
 * them and cut between characters; undefined for a line without a word.
 */
export function untitledFileWords(line: string): string | undefined {
	const text = line
		.slice(0, UNTITLED_FILE_LINE_LENGTH)
		.trim()
		.replaceAll(/\s+/gu, ' ')
		.replaceAll(RIGHT_TO_LEFT_OVERRIDE, '');
	const cut =
		text.length > NAME_LENGTH ? new Intl.Segmenter().segment(text).containing(NAME_LENGTH) : null;
	const words = text.slice(0, cut?.index ?? NAME_LENGTH);
	return WORD_CHARACTER.test(words) ? words : undefined;
}
