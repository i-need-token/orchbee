import type { FloatingFrameTier } from './floating-frame-mode';

/** A box in the Workbench root's coordinates, in CSS pixels. */
export interface FloatingFrameBox {
	readonly height: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
}

/** What a floating frame lies over, measured in the Workbench root. */
export interface FloatingFrameRegions {
	/** The docked Sidebar's left and right edges, or null while the Sidebar is not docked. */
	readonly sidebar: { readonly left: number; readonly right: number } | null;
	/** The terminal area, from the 36px row down to the window's bottom. */
	readonly terminal: FloatingFrameBox;
	/** The Workbench root's width. */
	readonly width: number;
}

/**
 * The part of the window a tier covers: the scrim dims it and the frame sits inside it, inset on
 * every side. Every tier starts below the 36px row and reaches the window's bottom, so the row stays
 * uncovered. Left-expand covers what default does while no Sidebar is docked, until the layout change
 * that withdrew it reaches the frame's tier.
 */
export function floatingFrameCover(
	regions: FloatingFrameRegions,
	tier: FloatingFrameTier,
): FloatingFrameBox {
	const { terminal } = regions;
	switch (tier) {
		case 'default':
			return terminal;
		case 'left-expand':
			return regions.sidebar === null
				? terminal
				: spanning(terminal, regions.sidebar.left, terminal.left + terminal.width);
		case 'full':
			return spanning(terminal, 0, regions.width);
	}
}

function spanning(terminal: FloatingFrameBox, left: number, right: number): FloatingFrameBox {
	return { height: terminal.height, left, top: terminal.top, width: Math.max(0, right - left) };
}
