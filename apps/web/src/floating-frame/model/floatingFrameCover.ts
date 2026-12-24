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
	/** A File Bar docked among the Areas of the terminal area; null where it stands beside them. */
	readonly fileBar: FloatingFrameBox | null;
	/** How much of the window's width the Sidebar takes at its left. */
	readonly sidebar: number;
	/**
	 * The terminal area, from the 36px row down to the window's bottom, without a File Bar that takes
	 * one of its sides from top to bottom.
	 */
	readonly terminal: FloatingFrameBox;
	/** The Workbench root's width. */
	readonly width: number;
}

/** What the scrim of an open frame dims, in the Workbench root's coordinates. */
export interface FloatingFrameCover extends FloatingFrameBox {
	/** A File Bar inside it, which it leaves out. */
	readonly gap: FloatingFrameBox | null;
	/**
	 * The stretch of the 1px line right above it, which ends the 36px row, that dims with it: the
	 * header of a File Bar beside the terminal area keeps its own.
	 */
	readonly line: Pick<FloatingFrameBox, 'left' | 'width'>;
}

/**
 * The part of the window the scrim of an open frame dims at its tier: the terminal area, which
 * leaves the Sidebar clear and, wherever it docks, the File Bar, or expanded the whole width. Both
 * start below the 36px row and reach the window's bottom, so the row stays uncovered.
 */
export function floatingFrameCover(
	regions: FloatingFrameRegions,
	tier: FloatingFrameTier,
): FloatingFrameCover {
	const { fileBar, sidebar, terminal, width } = regions;
	if (tier !== 'full') {
		return { ...terminal, gap: fileBar, line: { left: terminal.left, width: terminal.width } };
	}
	// A File Bar at the left stands between the Sidebar and the terminal area.
	const start = terminal.left > sidebar ? terminal.left : 0;
	return {
		gap: null,
		height: terminal.height,
		left: 0,
		line: { left: start, width: terminal.left + terminal.width - start },
		top: terminal.top,
		width,
	};
}
