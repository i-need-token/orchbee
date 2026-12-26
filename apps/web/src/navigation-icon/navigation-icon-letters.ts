/** A character that fills a whole square, as Chinese, Japanese and Korean characters do. */
const WIDE_CHARACTER =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u{FF00}-\u{FFEF}]/u;

/** A pictograph a system draws as an emoji: one that is an emoji by itself, or one marked as such. */
const PICTOGRAPH = String.raw`(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)\p{Emoji_Modifier}?`;

/**
 * How an emoji begins: a flag's two letters, a keycap, or a pictograph with its skin tone and the
 * parts joined to it. A sign that is drawn as text unless marked, as `©`, is none.
 */
const EMOJI = new RegExp(
	String.raw`^(?:\p{Regional_Indicator}{2}|[\d#*]\uFE0F?\u20E3|${PICTOGRAPH}(?:\u200D(?:${PICTOGRAPH}|\p{Extended_Pictographic}))*)`,
	'u',
);

const WHOLE_CHARACTERS = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * The characters of a text as a person counts them, so that an emoji with every mark that belongs to
 * it, or a letter with its accents, is one; the spaces between are left out.
 */
function characters(text: string): readonly string[] {
	return [...WHOLE_CHARACTERS.segment(text.normalize('NFC'))]
		.map(({ segment }) => segment)
		.filter((character) => character.trim() !== '');
}

/**
 * Words end at anything that is neither a letter with its marks nor a digit, and where a capital
 * follows a small letter.
 */
const WORD_BREAK = /[^\p{L}\p{M}\p{N}]+|(?<=\p{Ll})(?=\p{Lu})/u;

/** The emoji a text begins with, with every mark that belongs to it; null where it begins otherwise. */
export function navigationIconLeadingEmoji(text: string): string | null {
	const [first] = characters(text);
	return first !== undefined && EMOJI.test(first) ? first : null;
}

/**
 * The letters an icon shows for a name: the first letters of its first two words, or the first two
 * letters of its only word, beginning with a capital. A name that begins with a character that
 * fills a square, as Chinese, Japanese and Korean names do, shows that one character. Null where
 * the name has neither a letter nor a digit.
 */
export function navigationIconLetters(name: string): string | null {
	const words = name
		.normalize('NFC')
		.split(WORD_BREAK)
		.filter((word) => word !== '');
	const [first, second] = words.map(characters);
	const initial = first?.[0];
	if (first === undefined || initial === undefined) return null;
	if (WIDE_CHARACTER.test(initial)) return initial;
	const capital = characters(initial.toUpperCase())[0] ?? initial;
	const next = second?.[0];
	if (next !== undefined && !WIDE_CHARACTER.test(next)) {
		return capital + (characters(next.toUpperCase())[0] ?? next);
	}
	const following = first[1];
	return following === undefined || WIDE_CHARACTER.test(following) ? capital : capital + following;
}

/** Whether a character takes a whole icon by itself: one that fills a square, or an emoji. */
function fillsIcon(character: string): boolean {
	return WIDE_CHARACTER.test(character) || EMOJI.test(character);
}

/**
 * The characters a person typed for an icon, as typed and kept to what an icon can show: the first
 * two, or the first alone where either fills a square, as a Chinese character or an emoji does. Null
 * where nothing was typed.
 */
export function navigationIconTypedText(typed: string): string | null {
	const [initial, following] = characters(typed);
	if (initial === undefined) return null;
	return fillsIcon(initial) || following === undefined || fillsIcon(following)
		? initial
		: initial + following;
}

/**
 * The room a letter takes beside another, in units of its size, in the interface face at the weight
 * an icon sets its letters in. Measured for the letters and digits of English; a letter with a mark
 * takes the room of the letter under it, and any other letter that of its kind.
 */
function advance(character: string): number {
	const [plain = character] = character.normalize('NFD');
	if ('MW@%'.includes(plain)) return 0.97;
	if ('mw'.includes(plain)) return 0.87;
	if ('ACDGHKNOQUVXY'.includes(plain)) return 0.74;
	if ('Iijl'.includes(plain)) return 0.27;
	if ("frt.,:;!'|".includes(plain)) return 0.38;
	if ('1-_'.includes(plain)) return 0.46;
	if (/[\p{Lu}\p{N}]/u.test(plain)) return 0.65;
	return 0.6;
}

/** The size of an icon's letters in the icon's sixteen units, and the height their baseline sits at. */
export interface NavigationIconLetterSetting {
	/** The baseline, so that capitals, or a square character's own box, stand in the middle. */
	readonly baseline: number;
	readonly size: number;
}

/**
 * Sets an icon's letters on their tile, which is the icon's whole box. Two letters stand at a little
 * over 9 px beside a Workspace's name, the same for every pair that leaves 2 px of the tile free on
 * both sides; a wider pair, as `MW`, is set as large as leaves that much. One letter stands at 11 px
 * and a character that fills a square at 12 px, below which its strokes run together.
 */
export function navigationIconLetterSetting(text: string): NavigationIconLetterSetting {
	const letters = characters(text);
	const [initial] = letters;
	if (initial !== undefined && WIDE_CHARACTER.test(initial)) {
		// A square character is centered in its own box, whose middle is 0.36 of its size above the
		// baseline.
		return { baseline: 8 + 10.7 * 0.36, size: 10.7 };
	}
	const width = letters.reduce((sum, letter) => sum + advance(letter), 0);
	const size = letters.length < 2 ? 10 : Math.min(8.2, Math.max(6, 12.4 / width));
	// Capitals are 0.73 of the size high in the interface face.
	return {
		baseline: Math.round((8 + (size * 0.73) / 2) * 100) / 100,
		size: Math.round(size * 100) / 100,
	};
}
