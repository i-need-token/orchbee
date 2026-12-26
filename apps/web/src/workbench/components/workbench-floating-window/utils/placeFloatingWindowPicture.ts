interface Size {
	readonly height: number;
	readonly width: number;
}

/** The part of the floating window's content that picture-in-picture shows, where it lies in it. */
export interface FloatingWindowPart extends Size {
	/** How far down the part picture-in-picture shows it at least, from 0 to 1. */
	readonly end: number;
	/**
	 * How the part fits: `text` to read never gets too small for that, nor larger than it is; a page
	 * shows across its whole `width`; an image shows `whole`.
	 */
	readonly fit: 'text' | 'whole' | 'width';
	readonly left: number;
	readonly top: number;
}

/** Where a picture of the floating window's content starts in picture-in-picture, and its scale. */
interface FloatingWindowPicture {
	readonly blockStart: number;
	readonly inlineStart: number;
	readonly scale: number;
}

/** The least scale text shows at, a little under 10px for a terminal's usual 13px. */
const READABLE_SCALE = 0.75;
/** What stays free below the last line of a part that is shown down to it, in px. */
const FOOT = 8;

/**
 * Places a picture of the content so that `part` starts at the left of `space` and fills its width.
 * Text too wide for that at a size to read shows its beginning, its rest cut, and text narrower than
 * `space` keeps its own size. The part shows from its top, or from as far below it as showing its
 * `end` takes. A part that shows whole stands in the middle of `space`, as large as fits and never
 * larger than it is.
 */
export function placeFloatingWindowPicture(
	part: FloatingWindowPart,
	space: Size,
): FloatingWindowPicture {
	const fill = space.width / part.width;
	if (part.fit === 'whole') {
		const scale = Math.min(1, fill, space.height / part.height);
		return {
			blockStart: (space.height - part.height * scale) / 2 - part.top * scale,
			inlineStart: (space.width - part.width * scale) / 2 - part.left * scale,
			scale,
		};
	}
	const scale = part.fit === 'text' ? Math.min(1, Math.max(fill, READABLE_SCALE)) : fill;
	const lead = Math.min(0, space.height - FOOT - part.height * part.end * scale);
	return { blockStart: lead - part.top * scale, inlineStart: -part.left * scale, scale };
}
