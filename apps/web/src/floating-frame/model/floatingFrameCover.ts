/** A box in the Workbench root's coordinates, in CSS pixels. */
export interface FloatingFrameBox {
	readonly height: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
}

/** What a floating frame lies over, measured in the Workbench root. */
export interface FloatingFrameRegions {
	/**
	 * The docked File Bar wherever it stands, among the Areas or beside them from top to bottom; null
	 * while none is docked.
	 */
	readonly dockedFileBar: FloatingFrameBox | null;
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

/** What a scrim dims under what opens over the layout, in the Workbench root's coordinates. */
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
 * The part of the window a scrim dims under what opens over the layout by itself, as the Peek does:
 * the terminal area, which leaves the Sidebar clear and, wherever it docks, the File Bar. It starts
 * below the 36px row and reaches the window's bottom, so the row stays uncovered. A floating frame
 * has no scrim.
 */
export function floatingFrameCover({
	fileBar,
	terminal,
}: FloatingFrameRegions): FloatingFrameCover {
	return { ...terminal, gap: fileBar, line: { left: terminal.left, width: terminal.width } };
}
