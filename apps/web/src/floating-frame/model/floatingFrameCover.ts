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
	/** The terminal area, from the 36px row down to the window's bottom. */
	readonly terminal: FloatingFrameBox;
	/** The Workbench root's width. */
	readonly width: number;
}

/**
 * The part of the window the scrim of an open frame dims at its tier: the terminal area, which
 * leaves the Sidebar and a File Bar at the layout's end clear, or expanded the whole width. Both start
 * below the 36px row and reach the window's bottom, so the row stays uncovered.
 */
export function floatingFrameCover(
	regions: FloatingFrameRegions,
	tier: FloatingFrameTier,
): FloatingFrameBox {
	const { terminal, width } = regions;
	return tier === 'full'
		? { height: terminal.height, left: 0, top: terminal.top, width }
		: terminal;
}
