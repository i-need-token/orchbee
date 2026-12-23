import type { GraphLabel } from '../model/graphReferences';

/** The widths of letters, in pixels, near enough to count how many labels fit. */
const LABEL_LETTER = 5.4;
const MESSAGE_LETTER = 5.8;
/** How many usual letters one takes that is as wide as it is high. */
const WIDE = 2.2;
/** What a label takes beside its names: its icon, its edges and the space after it. */
const LABEL_EXTRA = 34;
const REMOTE_EXTRA = 10;
const WIDEST_LABEL = 198;
/** The `+2` that counts the labels left out. */
const COUNT = 26;
/** From where on letters are that wide. */
const FIRST_WIDE = 0x2e80;
/** How much of its room a long message keeps, whatever labels it has. */
const MESSAGE_PART = 0.5;

/** How wide a text is, counted no further than to `most`. */
function widthOf(text: string, letter: number, most: number): number {
	let width = 0;
	for (let index = 0; index < text.length && width < most; index += 1) {
		width += text.charCodeAt(index) < FIRST_WIDE ? letter : letter * WIDE;
	}
	return Math.min(width, most);
}

function labelWidth({ reference, remotes }: GraphLabel): number {
	const names = remotes.reduce(
		(sum, { remote }) => sum + REMOTE_EXTRA + widthOf(remote ?? '', LABEL_LETTER, WIDEST_LABEL),
		widthOf(reference.short, LABEL_LETTER, WIDEST_LABEL),
	);
	return Math.min(WIDEST_LABEL, LABEL_EXTRA + names);
}

/**
 * How many of a commit's labels its row names before it counts the rest: as many as fit beside the
 * message, or beside half of the room where the message is longer than that, and always the first.
 */
export function labelsThatFit(
	labels: readonly GraphLabel[],
	message: string,
	room: number,
): number {
	if (labels.length < 2) return labels.length;
	let left = room - widthOf(message, MESSAGE_LETTER, room * MESSAGE_PART);
	let fit = 0;
	for (const label of labels) {
		left -= labelWidth(label);
		const others = fit + 1 < labels.length ? COUNT : 0;
		if (fit > 0 && left < others) break;
		fit += 1;
	}
	return fit;
}
