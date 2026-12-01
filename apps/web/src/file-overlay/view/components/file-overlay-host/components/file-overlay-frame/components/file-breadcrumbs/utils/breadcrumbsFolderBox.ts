/** How tall VS Code's arrow between a breadcrumb and its folder is, and half as wide. */
const ARROW_SIZE = 8;

/** Where the folder a breadcrumb opens shows in the window, in CSS pixels. */
export interface BreadcrumbsFolderBox {
	/** How far along the top edge the arrow's box starts. */
	readonly arrow: number;
	readonly left: number;
	/** The most height its rows may take. */
	readonly mostRows: number;
	readonly top: number;
	readonly width: number;
}

/**
 * Where VS Code shows the folder a breadcrumb opens: below the breadcrumb, with the arrow at the press,
 * or a third along the breadcrumb for a key, and kept within the window.
 */
export function breadcrumbsFolderBox(
	breadcrumb: Pick<DOMRect, 'bottom' | 'left' | 'width'>,
	view: Pick<Window, 'innerHeight' | 'innerWidth'>,
	pressedAt: number | null,
): BreadcrumbsFolderBox {
	const mostWidth = view.innerWidth - ARROW_SIZE;
	const width = Math.min(mostWidth, Math.max(240, mostWidth / 4.17));
	const top = breadcrumb.bottom + ARROW_SIZE;
	let mostHeight = Math.min(view.innerHeight * 0.7, 300);
	if (top + mostHeight >= view.innerHeight) mostHeight = view.innerHeight - top - 30;
	let left = Math.min(breadcrumb.left, mostWidth - width);
	let arrow = (pressedAt ?? breadcrumb.left + breadcrumb.width * 0.3) - left;
	const mostArrow = width - 2 * ARROW_SIZE;
	if (pressedAt !== null && arrow > mostArrow) {
		left = Math.min(mostWidth - width, left + arrow - mostArrow);
		arrow = mostArrow;
	}
	return {
		arrow: Math.max(0, arrow),
		left,
		mostRows: Math.max(0, mostHeight - 2 * ARROW_SIZE),
		top,
		width,
	};
}
