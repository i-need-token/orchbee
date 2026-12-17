interface Size {
	readonly height: number;
	readonly width: number;
}

/** Where a picture of the floating window's content starts in picture-in-picture, and its scale. */
interface FloatingWindowPicture {
	readonly blockStart: number;
	readonly inlineStart: number;
	readonly scale: number;
}

/**
 * Places a picture of `content` in `space`. With `keep`, how far down the content to show at least,
 * from 0 to 1, the picture fills the width and starts at the content's top, or as far below it as
 * showing that much takes, its rest cut. Without it all of the content shows, in the middle.
 */
export function placeFloatingWindowPicture(
	content: Size,
	space: Size,
	keep: number | null,
): FloatingWindowPicture {
	if (keep === null) {
		const scale = Math.min(space.width / content.width, space.height / content.height);
		return {
			blockStart: (space.height - content.height * scale) / 2,
			inlineStart: (space.width - content.width * scale) / 2,
			scale,
		};
	}
	const scale = space.width / content.width;
	return {
		blockStart: Math.min(0, space.height - content.height * scale * keep),
		inlineStart: 0,
		scale,
	};
}
